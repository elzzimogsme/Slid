/**
 * A small, honest implementation of the firebase-admin Firestore surface this app uses, on top of the
 * Firestore REST API (v1). It exists so the existing server modules run unchanged inside Google Apps Script,
 * where the Admin SDK (gRPC) cannot run. Transactions are real server-side transactions
 * (beginTransaction → reads with the transaction id → commit, retried on ABORTED).
 */
import { platform } from './platform';
import { authHeader, emulators, projectId } from './google-auth';
import { b64decode, b64encode } from './bytes';

// ---------------------------------------------------------------- value types
export class Timestamp {
  constructor(
    public readonly seconds: number,
    public readonly nanoseconds: number,
  ) {}
  static now() {
    return Timestamp.fromMillis(Date.now());
  }
  static fromMillis(ms: number) {
    const s = Math.floor(ms / 1000);
    return new Timestamp(s, Math.round((ms - s * 1000) * 1e6));
  }
  static fromDate(d: Date) {
    return Timestamp.fromMillis(d.getTime());
  }
  toMillis() {
    return this.seconds * 1000 + Math.floor(this.nanoseconds / 1e6);
  }
  toDate() {
    return new Date(this.toMillis());
  }
  isEqual(o: Timestamp) {
    return o instanceof Timestamp && o.seconds === this.seconds && o.nanoseconds === this.nanoseconds;
  }
  valueOf() {
    return String(this.seconds).padStart(12, '0') + '.' + String(this.nanoseconds).padStart(9, '0');
  }
  toJSON() {
    return { seconds: this.seconds, nanoseconds: this.nanoseconds };
  }
  /** RFC 3339 with nanosecond precision, as the REST API wants. */
  iso() {
    const d = new Date(this.seconds * 1000).toISOString().replace('.000Z', '');
    return `${d}.${String(this.nanoseconds).padStart(9, '0')}Z`;
  }
  static fromIso(s: string) {
    const m = /^(.*?)(?:\.(\d+))?Z$/.exec(s);
    const sec = Math.floor(Date.parse(m![1] + 'Z') / 1000);
    const ns = m![2] ? Number((m![2] + '000000000').slice(0, 9)) : 0;
    return new Timestamp(sec, ns);
  }
}

type Sentinel =
  | { k: 'inc'; n: number }
  | { k: 'ts' }
  | { k: 'del' }
  | { k: 'union'; v: unknown[] }
  | { k: 'remove'; v: unknown[] };
export class FieldValue {
  private constructor(readonly s: Sentinel) {}
  static increment(n: number) {
    return new FieldValue({ k: 'inc', n });
  }
  static serverTimestamp() {
    return new FieldValue({ k: 'ts' });
  }
  static delete() {
    return new FieldValue({ k: 'del' });
  }
  static arrayUnion(...v: unknown[]) {
    return new FieldValue({ k: 'union', v });
  }
  static arrayRemove(...v: unknown[]) {
    return new FieldValue({ k: 'remove', v });
  }
}

export class FieldPath {
  constructor(...public_segments: string[]) {
    this.segments = public_segments;
  }
  readonly segments: string[];
  static documentId() {
    return new FieldPath('__name__');
  }
}

type AggKind = { kind: 'count' } | { kind: 'sum' | 'avg'; field: string };
export class AggregateField {
  private constructor(readonly spec: AggKind) {}
  static count() {
    return new AggregateField({ kind: 'count' });
  }
  static sum(field: string) {
    return new AggregateField({ kind: 'sum', field });
  }
  static average(field: string) {
    return new AggregateField({ kind: 'avg', field });
  }
}

export type DocumentData = { [field: string]: any };

// ---------------------------------------------------------------- encoding
type Value = Record<string, any>;
const isPlain = (v: unknown): v is Record<string, unknown> => {
  if (v === null || typeof v !== 'object') return false;
  const p = Object.getPrototypeOf(v);
  return p === Object.prototype || p === null;
};
const SIMPLE = /^[A-Za-z_][A-Za-z0-9_]*$/;
const seg = (s: string) => (SIMPLE.test(s) ? s : '`' + s.replace(/\\/g, '\\\\').replace(/`/g, '\\`') + '`');
const fpath = (segments: string[]) => segments.map(seg).join('.');

function encode(v: unknown): Value {
  if (v === null || v === undefined) return { nullValue: null };
  switch (typeof v) {
    case 'boolean':
      return { booleanValue: v };
    case 'number':
      if (!Number.isFinite(v)) throw new Error('Firestore cannot store NaN or Infinity');
      return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
    case 'string':
      return { stringValue: v };
    case 'bigint':
      return { integerValue: String(v) };
  }
  if (v instanceof Timestamp) return { timestampValue: v.iso() };
  if (v instanceof Date) return { timestampValue: Timestamp.fromDate(v).iso() };
  if (v instanceof DocRef) return { referenceValue: v.fullName };
  if (v instanceof FieldValue) throw new Error('FieldValue is not allowed inside arrays or as a query value');
  if (Array.isArray(v)) return { arrayValue: { values: v.map(encode) } };
  if (v instanceof Uint8Array) return { bytesValue: b64encode(v) };
  if (isPlain(v)) {
    const fields: Record<string, Value> = {};
    for (const [k, x] of Object.entries(v)) if (x !== undefined) fields[k] = encode(x);
    return { mapValue: { fields } };
  }
  throw new Error(`Unsupported Firestore value: ${Object.prototype.toString.call(v)}`);
}

function decode(v: Value): any {
  if ('nullValue' in v) return null;
  if ('booleanValue' in v) return v.booleanValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return typeof v.doubleValue === 'string' ? Number(v.doubleValue) : v.doubleValue;
  if ('stringValue' in v) return v.stringValue;
  if ('timestampValue' in v) return Timestamp.fromIso(v.timestampValue);
  if ('referenceValue' in v) return v.referenceValue;
  if ('bytesValue' in v) return b64decode(v.bytesValue);
  if ('arrayValue' in v) return (v.arrayValue.values ?? []).map(decode);
  if ('mapValue' in v) return decodeFields(v.mapValue.fields ?? {});
  if ('geoPointValue' in v) return v.geoPointValue;
  return null;
}
const decodeFields = (f: Record<string, Value>) => {
  const o: DocumentData = {};
  for (const k of Object.keys(f)) o[k] = decode(f[k]);
  return o;
};

interface Transform {
  fieldPath: string;
  increment?: Value;
  setToServerValue?: 'REQUEST_TIME';
  appendMissingElements?: { values: Value[] };
  removeAllFromArray?: { values: Value[] };
}
interface Built {
  fields: Record<string, Value>;
  leaves: string[];
  deletes: string[];
  transforms: Transform[];
}

/** Splits a document body into plain fields, merge-mask leaf paths, deletes and field transforms. */
function build(data: Record<string, unknown>, prefix: string[], out: Built, allowDelete: boolean): Record<string, Value> {
  const fields: Record<string, Value> = {};
  for (const [k, v] of Object.entries(data)) {
    if (v === undefined) continue; // ignoreUndefinedProperties
    const path = [...prefix, k];
    if (v instanceof FieldValue) {
      const s = v.s;
      const fp = fpath(path);
      if (s.k === 'inc') out.transforms.push({ fieldPath: fp, increment: encode(s.n) });
      else if (s.k === 'ts') out.transforms.push({ fieldPath: fp, setToServerValue: 'REQUEST_TIME' });
      else if (s.k === 'union') out.transforms.push({ fieldPath: fp, appendMissingElements: { values: s.v.map(encode) } });
      else if (s.k === 'remove') out.transforms.push({ fieldPath: fp, removeAllFromArray: { values: s.v.map(encode) } });
      else if (allowDelete) out.deletes.push(fp);
      else throw new Error('FieldValue.delete() is only valid with update() or set({merge:true})');
      continue;
    }
    if (isPlain(v) && Object.keys(v).length) {
      const sub = build(v, path, out, allowDelete);
      if (Object.keys(sub).length) fields[k] = { mapValue: { fields: sub } };
      continue;
    }
    fields[k] = encode(v);
    out.leaves.push(fpath(path));
  }
  return fields;
}

// ---------------------------------------------------------------- transport
export class FirestoreError extends Error {
  constructor(
    message: string,
    public httpStatus: number,
    public status: string,
  ) {
    super(message);
  }
  get code(): number {
    return ({ NOT_FOUND: 5, ALREADY_EXISTS: 6, ABORTED: 10, FAILED_PRECONDITION: 9, PERMISSION_DENIED: 7, INVALID_ARGUMENT: 3 } as Record<string, number>)[this.status] ?? 2;
  }
}

class Conn {
  get base() {
    const host = emulators.firestore();
    return `${host ? 'http://' + host : 'https://firestore.googleapis.com'}/v1/projects/${projectId()}/databases/(default)/documents`;
  }
  get root() {
    return `projects/${projectId()}/databases/(default)/documents`;
  }
  async call(path: string, body: unknown): Promise<any> {
    const res = await platform().fetch({
      url: this.base + path,
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(await authHeader(emulators.firestore())) },
      body: JSON.stringify(body),
    });
    let json: any;
    try {
      json = JSON.parse(res.text);
    } catch {
      throw new FirestoreError(`Firestore returned a non-JSON response (${res.status})`, res.status, 'UNKNOWN');
    }
    const err = Array.isArray(json) ? json.find((x) => x?.error)?.error : json?.error;
    if (res.status >= 400 || err) {
      throw new FirestoreError(err?.message ?? `Firestore error ${res.status}`, res.status, err?.status ?? 'UNKNOWN');
    }
    return json;
  }
}
const conn = new Conn();

const ALNUM = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
function autoId() {
  let id = '';
  while (id.length < 20) {
    const b = platform().randomBytes(32);
    for (let i = 0; i < b.length && id.length < 20; i++) if (b[i] < 248) id += ALNUM[b[i] % 62];
  }
  return id;
}

// ---------------------------------------------------------------- writes
interface Write {
  update?: { name: string; fields: Record<string, Value> };
  updateMask?: { fieldPaths: string[] };
  updateTransforms?: Transform[];
  delete?: string;
  currentDocument?: { exists: boolean };
}
type Sink = (w: Write) => void;

function writeSet(ref: DocRef, data: Record<string, unknown>, merge: boolean, precondition?: boolean): Write {
  const out: Built = { fields: {}, leaves: [], deletes: [], transforms: [] };
  const fields = build(data, [], out, merge);
  const w: Write = { update: { name: ref.fullName, fields } };
  if (merge) w.updateMask = { fieldPaths: [...out.leaves, ...out.deletes] };
  if (out.transforms.length) w.updateTransforms = out.transforms;
  if (precondition !== undefined) w.currentDocument = { exists: precondition };
  return w;
}
function writeUpdate(ref: DocRef, data: Record<string, unknown>): Write {
  const out: Built = { fields: {}, leaves: [], deletes: [], transforms: [] };
  const masks: string[] = [];
  const fields: Record<string, Value> = {};
  for (const [key, v] of Object.entries(data)) {
    if (v === undefined) continue;
    const path = key.split('.');
    if (v instanceof FieldValue || (isPlain(v) && Object.keys(v).length === 0)) {
      const sub = build({ [path[path.length - 1]]: v }, path.slice(0, -1), out, true);
      if (!(v instanceof FieldValue)) {
        masks.push(fpath(path));
        setPath(fields, path, sub[path[path.length - 1]]);
      }
      continue;
    }
    if (isPlain(v)) {
      // Whole map is replaced at this path; nested sentinels become transforms.
      const sub = build(v, path, out, false);
      masks.push(fpath(path));
      setPath(fields, path, { mapValue: { fields: sub } });
      continue;
    }
    masks.push(fpath(path));
    setPath(fields, path, encode(v));
  }
  const w: Write = { update: { name: ref.fullName, fields }, updateMask: { fieldPaths: [...masks, ...out.deletes] }, currentDocument: { exists: true } };
  if (out.transforms.length) w.updateTransforms = out.transforms;
  return w;
}
function setPath(fields: Record<string, Value>, path: string[], v: Value) {
  let cur = fields;
  for (let i = 0; i < path.length - 1; i++) {
    const next = (cur[path[i]] ??= { mapValue: { fields: {} } });
    cur = (next.mapValue.fields ??= {});
  }
  cur[path[path.length - 1]] = v;
}

async function commit(writes: Write[], transaction?: string) {
  if (!writes.length && !transaction) return;
  return conn.call(':commit', { writes, ...(transaction ? { transaction } : {}) });
}

// ---------------------------------------------------------------- snapshots & refs
export class DocSnap {
  constructor(
    readonly ref: DocRef,
    private raw: { fields?: Record<string, Value>; createTime?: string; updateTime?: string } | null,
  ) {}
  get id() {
    return this.ref.id;
  }
  get exists() {
    return !!this.raw;
  }
  data(): DocumentData | undefined {
    return this.raw ? decodeFields(this.raw.fields ?? {}) : undefined;
  }
  get(field: string) {
    let cur: any = this.data();
    for (const s of field.split('.')) cur = cur?.[s];
    return cur;
  }
  get createTime() {
    return this.raw?.createTime ? Timestamp.fromIso(this.raw.createTime) : undefined;
  }
  get updateTime() {
    return this.raw?.updateTime ? Timestamp.fromIso(this.raw.updateTime) : undefined;
  }
}

export class QDocSnap extends DocSnap {
  data(): DocumentData {
    return super.data()!;
  }
}

export class QuerySnap {
  constructor(readonly docs: QDocSnap[]) {}
  get size() {
    return this.docs.length;
  }
  get empty() {
    return this.docs.length === 0;
  }
  forEach(f: (d: QDocSnap) => void) {
    this.docs.forEach(f);
  }
}

export class DocRef {
  constructor(
    readonly db: Firestore,
    readonly path: string,
  ) {}
  get id() {
    return this.path.slice(this.path.lastIndexOf('/') + 1);
  }
  get fullName() {
    return `${conn.root}/${this.path}`;
  }
  get parent(): CollectionRef {
    return new CollectionRef(this.db, this.path.slice(0, this.path.lastIndexOf('/')));
  }
  collection(name: string) {
    return new CollectionRef(this.db, `${this.path}/${name}`);
  }
  async get(): Promise<DocSnap> {
    const [s] = await getDocs(this.db, [this]);
    return s;
  }
  async set(data: DocumentData, opts?: { merge?: boolean }) {
    await commit([writeSet(this, data, !!opts?.merge)]);
  }
  async create(data: DocumentData) {
    await commit([writeSet(this, data, false, false)]);
  }
  async update(data: DocumentData) {
    await commit([writeUpdate(this, data)]);
  }
  async delete() {
    await commit([{ delete: this.fullName }]);
  }
}

async function getDocs(db: Firestore, refs: DocRef[], transaction?: string): Promise<DocSnap[]> {
  if (!refs.length) return [];
  const names = Array.from(new Set(refs.map((r) => r.fullName)));
  const res = (await conn.call(':batchGet', { documents: names, ...(transaction ? { transaction } : {}) })) as any[];
  const found = new Map<string, any>();
  for (const r of res) if (r.found) found.set(r.found.name, r.found);
  return refs.map((r) => new DocSnap(r, found.get(r.fullName) ?? null));
}

type Op = '==' | '!=' | '<' | '<=' | '>' | '>=' | 'in' | 'not-in' | 'array-contains' | 'array-contains-any';
const OPS: Record<Op, string> = {
  '==': 'EQUAL', '!=': 'NOT_EQUAL', '<': 'LESS_THAN', '<=': 'LESS_THAN_OR_EQUAL', '>': 'GREATER_THAN', '>=': 'GREATER_THAN_OR_EQUAL',
  in: 'IN', 'not-in': 'NOT_IN', 'array-contains': 'ARRAY_CONTAINS', 'array-contains-any': 'ARRAY_CONTAINS_ANY',
};

interface QState {
  filters: { field: string; op: Op; value: unknown }[];
  orders: { field: string; dir: 'asc' | 'desc' }[];
  limit?: number;
}

export class Query {
  constructor(
    readonly db: Firestore,
    readonly collectionPath: string,
    protected q: QState = { filters: [], orders: [] },
  ) {}
  protected next(p: Partial<QState>) {
    return new Query(this.db, this.collectionPath, { ...this.q, ...p });
  }
  where(field: string | FieldPath, op: Op, value: unknown) {
    const f = field instanceof FieldPath ? field.segments.join('.') : field;
    return this.next({ filters: [...this.q.filters, { field: f, op, value }] });
  }
  orderBy(field: string | FieldPath, dir: 'asc' | 'desc' = 'asc') {
    const f = field instanceof FieldPath ? field.segments.join('.') : field;
    return this.next({ orders: [...this.q.orders, { field: f, dir }] });
  }
  limit(n: number) {
    return this.next({ limit: n });
  }
  private fieldRef(field: string) {
    return { fieldPath: field === '__name__' ? '__name__' : fpath(field.split('.')) };
  }
  private value(field: string, v: unknown): Value {
    if (field === '__name__' && typeof v === 'string') return { referenceValue: `${conn.root}/${this.collectionPath}/${v}` };
    return encode(v);
  }
  /** @internal */
  structured() {
    const idx = this.collectionPath.lastIndexOf('/');
    const sq: any = { from: [{ collectionId: this.collectionPath.slice(idx + 1) }] };
    const fs = this.q.filters.map((f) => ({
      fieldFilter: { field: this.fieldRef(f.field), op: OPS[f.op], value: Array.isArray(f.value) && (f.op === 'in' || f.op === 'not-in' || f.op === 'array-contains-any') ? { arrayValue: { values: f.value.map((x) => this.value(f.field, x)) } } : this.value(f.field, f.value) },
    }));
    if (fs.length === 1) sq.where = fs[0];
    else if (fs.length) sq.where = { compositeFilter: { op: 'AND', filters: fs } };
    if (this.q.orders.length) sq.orderBy = this.q.orders.map((o) => ({ field: this.fieldRef(o.field), direction: o.dir === 'desc' ? 'DESCENDING' : 'ASCENDING' }));
    if (this.q.limit !== undefined) sq.limit = this.q.limit;
    return sq;
  }
  private parentUrl() {
    const idx = this.collectionPath.lastIndexOf('/');
    return idx < 0 ? '' : '/' + this.collectionPath.slice(0, idx);
  }
  /** @internal */
  async run(transaction?: string): Promise<QuerySnap> {
    const res = (await conn.call(`${this.parentUrl()}:runQuery`, { structuredQuery: this.structured(), ...(transaction ? { transaction } : {}) })) as any[];
    return new QuerySnap(res.filter((r) => r.document).map((r) => new QDocSnap(new DocRef(this.db, r.document.name.slice(conn.root.length + 1)), r.document)));
  }
  get() {
    return this.run();
  }
  aggregate(spec: Record<string, AggregateField>) {
    return {
      get: async () => {
        const aliases = Object.keys(spec);
        const aggregations = aliases.map((alias) => {
          const s = spec[alias].spec;
          return s.kind === 'count' ? { alias, count: {} } : { alias, [s.kind === 'sum' ? 'sum' : 'avg']: { field: this.fieldRef(s.field) } };
        });
        const res = (await conn.call(`${this.parentUrl()}:runAggregationQuery`, { structuredAggregationQuery: { structuredQuery: this.structured(), aggregations } })) as any[];
        const fields = res.find((r) => r.result)?.result?.aggregateFields ?? {};
        const data: Record<string, number | null> = {};
        for (const a of aliases) data[a] = fields[a] ? decode(fields[a]) : spec[a].spec.kind === 'avg' ? null : 0;
        return { data: () => data };
      },
    };
  }
  count() {
    const agg = this.aggregate({ count: AggregateField.count() });
    return { get: async () => { const c = Number((await agg.get()).data().count); return { data: () => ({ count: c }) }; } };
  }
}

export class CollectionRef extends Query {
  constructor(db: Firestore, readonly path: string) {
    super(db, path);
  }
  get id() {
    return this.path.slice(this.path.lastIndexOf('/') + 1);
  }
  doc(id?: string) {
    return new DocRef(this.db, `${this.path}/${id ?? autoId()}`);
  }
  async add(data: DocumentData) {
    const ref = this.doc();
    await ref.create(data);
    return ref;
  }
}

// ---------------------------------------------------------------- batch & transactions
export class WriteBatch {
  private writes: Write[] = [];
  set(ref: DocRef, data: DocumentData, opts?: { merge?: boolean }) {
    this.writes.push(writeSet(ref, data, !!opts?.merge));
    return this;
  }
  create(ref: DocRef, data: DocumentData) {
    this.writes.push(writeSet(ref, data, false, false));
    return this;
  }
  update(ref: DocRef, data: DocumentData) {
    this.writes.push(writeUpdate(ref, data));
    return this;
  }
  delete(ref: DocRef) {
    this.writes.push({ delete: ref.fullName });
    return this;
  }
  async commit() {
    for (let i = 0; i < this.writes.length; i += 400) await commit(this.writes.slice(i, i + 400));
    this.writes = [];
  }
}

export class Transaction {
  writes: Write[] = [];
  constructor(
    private db: Firestore,
    readonly id: string,
  ) {}
  get(x: DocRef | Query): Promise<any> {
    return x instanceof DocRef ? getDocs(this.db, [x], this.id).then((r) => r[0]) : x.run(this.id);
  }
  getAll(...refs: DocRef[]) {
    return getDocs(this.db, refs, this.id);
  }
  set(ref: DocRef, data: DocumentData, opts?: { merge?: boolean }) {
    this.writes.push(writeSet(ref, data, !!opts?.merge));
    return this;
  }
  create(ref: DocRef, data: DocumentData) {
    this.writes.push(writeSet(ref, data, false, false));
    return this;
  }
  update(ref: DocRef, data: DocumentData) {
    this.writes.push(writeUpdate(ref, data));
    return this;
  }
  delete(ref: DocRef) {
    this.writes.push({ delete: ref.fullName });
    return this;
  }
}

export class Firestore {
  settings(_: unknown) {}
  collection(path: string) {
    return new CollectionRef(this, path);
  }
  doc(path: string) {
    return new DocRef(this, path);
  }
  batch() {
    return new WriteBatch();
  }
  getAll(...refs: DocRef[]) {
    return getDocs(this, refs);
  }
  async runTransaction<T>(fn: (tx: Transaction) => Promise<T>, opts?: { maxAttempts?: number }): Promise<T> {
    const max = opts?.maxAttempts ?? 8;
    for (let attempt = 1; ; attempt++) {
      let transaction: string;
      try {
        ({ transaction } = await conn.call(':beginTransaction', { options: { readWrite: {} } }));
      } catch (e) {
        if (e instanceof FirestoreError && e.status === 'ABORTED' && attempt < max) {
          await platform().sleep(Math.min(1500, 40 * 2 ** attempt));
          continue;
        }
        throw e;
      }
      const tx = new Transaction(this, transaction);
      let committed = false;
      try {
        const result = await fn(tx);
        await commit(tx.writes, transaction);
        committed = true;
        return result;
      } catch (e) {
        if (!committed) await conn.call(':rollback', { transaction }).catch(() => {});
        const aborted = e instanceof FirestoreError && (e.status === 'ABORTED' || e.status === 'FAILED_PRECONDITION' && /transaction/i.test(e.message));
        if (aborted && attempt < max) {
          // Exponential back-off with jitter, like the Admin SDK.
          await platform().sleep(Math.min(1500, 40 * 2 ** attempt) * (0.5 + platform().randomBytes(1)[0] / 255));
          continue;
        }
        throw e;
      }
    }
  }
}

let instance: Firestore | undefined;
export function getFirestore(_app?: unknown): Firestore {
  return (instance ??= new Firestore());
}

// Type names the server modules use (they were the Admin SDK's ambient `FirebaseFirestore` namespace).
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace FirebaseFirestore {
    type DocumentData = import('./firestore').DocumentData;
    type DocumentSnapshot = import('./firestore').DocSnap;
    type QueryDocumentSnapshot = import('./firestore').QDocSnap;
    type DocumentReference = import('./firestore').DocRef;
    type Transaction = import('./firestore').Transaction;
    type Query = import('./firestore').Query;
    type Timestamp = import('./firestore').Timestamp;
  }
}

import 'server-only';
// Operational reporting (non-personal fields) to a Google Sheet; queued per request and flushed once at its end.
export { report } from '../../../gas/src/shims/reporting';

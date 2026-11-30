export {
  PROOFLAB_CLI_VERSION,
  runCli,
  type RunCliDeps,
} from './cli.js';
export { createDefaultCliEngine } from './engineFactory.js';
export {
  probeMcpStdioHandshake,
  runDoctor,
  type DoctorAgentStatus,
  type DoctorCheckItem,
  type DoctorCheckStatus,
  type DoctorMcpHandshakeResult,
  type DoctorReport,
  type RunDoctorOptions,
} from './doctor.js';
export {
  startDashboardServer,
  type DashboardAuditsPayload,
  type DashboardServerOptions,
  type StartedDashboardServer,
} from './dashboardServer.js';
export * from './harnesses/index.js';

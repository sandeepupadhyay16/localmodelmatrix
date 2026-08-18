export const logger = {
  info: (msg: string, ...args: any[]) => {
    console.log(`\x1b[36m[INFO]\x1b[0m \x1b[90m${new Date().toISOString().substring(11, 19)}\x1b[0m ${msg}`, ...args);
  },
  success: (msg: string, ...args: any[]) => {
    console.log(`\x1b[32m[PASS]\x1b[0m \x1b[90m${new Date().toISOString().substring(11, 19)}\x1b[0m ${msg}`, ...args);
  },
  warn: (msg: string, ...args: any[]) => {
    console.warn(`\x1b[33m[WARN]\x1b[0m \x1b[90m${new Date().toISOString().substring(11, 19)}\x1b[0m ${msg}`, ...args);
  },
  error: (msg: string, ...args: any[]) => {
    console.error(`\x1b[31m[FAIL]\x1b[0m \x1b[90m${new Date().toISOString().substring(11, 19)}\x1b[0m ${msg}`, ...args);
  },
  benchmark: (msg: string, ...args: any[]) => {
    console.log(`\x1b[35m[BENCH]\x1b[0m \x1b[90m${new Date().toISOString().substring(11, 19)}\x1b[0m ${msg}`, ...args);
  }
};

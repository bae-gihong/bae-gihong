import { runCli } from "./interfaces/cli/index.ts";

process.exitCode = await runCli(process.argv.slice(2));

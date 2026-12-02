/**
 * mochilara/bin/mochilara.js — CLI entry point.
 *
 * mbjs has no `process.argv` (verified), so the command line arrives through
 * the `MOCHILARA_ARGS` environment variable:
 *
 *   MOCHILARA_ARGS="migrate --force" mbjs.exe bin/mochilara.js
 *
 * Run in-process instead when you need full control:
 *
 *   import { Artisan } from 'mochilara';
 *   const art = new Artisan();
 *   art.command('greet', 'Say hi', (args, opts, io) => { io.line('hi ' + args[0]); });
 *   art.handle(['greet', 'berry']);
 */

import * as std from 'mbjs:std';
import { Artisan, argsFromEnv, VERSION, IO } from '../node_modules/mochilara/src/index.js';

const art = new Artisan();

art.command('list', 'List available commands', (args, options, io) => {
  for (const cmd of art.commands()) io.twoColumn(cmd.name, cmd.description);
  return 0;
});

art.command('version', 'Print the framework version', (args, options, io) => {
  io.line('MochiLara ' + VERSION);
  return 0;
});

// The app may register its own commands by defining artisan.js and re-using
// `art`; for the reference CLI the built-ins are enough.
const io = new IO();
const status = art.fromEnv(io);
std.puts(io.output() + '\n');
std.exit(status);

import {workerData, parentPort} from 'node:worker_threads';
import {execute} from '../desktop/engine.mjs';
// No host or filesystem access. Imported projects are checked by the CLI.
const result=execute({source:workerData,mode:'check'});
parentPort.postMessage(result.code===3 ? {} : result);

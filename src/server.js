// server.js handles the http server backend for Electron

// System dependencies
import {
  Server as ioServer
} from 'socket.io';
import express from 'express';
import path from 'path';
import ip from 'ip';
import net from 'net';
import http from 'http';
// import https from 'https';


// App dependencies
import {
  rootDir,
  debug_log,
  status,
  config,
} from './core.js';


// Global variables
const io = new ioServer({allowRequest: allowServerRequest});
const app = express();
app.use(checkRequestOrigin); // do this first to catch all requests

var httpServer;
var connectionHandlers = [];
var docReadyHandlers = [];


function addConnectionHandler(handler) {
  removeConnectionHandler(handler);
  connectionHandlers.push(handler);
}

function removeConnectionHandler(handler) {
  let index = connectionHandlers.indexOf(handler);
  if (index >= 0) {
    connectionHandlers.splice(index, 1);
  }
}

function addDocReadyHandler(handler) {
  removeDocReadyHandler(handler);
  docReadyHandlers.push(handler);
}

function removeDocReadyHandler(handler) {
  let index = docReadyHandlers.indexOf(handler);
  if (index >= 0) {
    docReadyHandlers.splice(index, 1);
  }
}

function onDocReady(callback) {
  serverEmit('status', status);
  const result = {
    platform: process.platform,
  };
  docReadyHandlers.forEach((x) => x(result));
  callback(result);
}

function onConnection(socket) {
  debug_log("New IO Connection ");

  const room = socket.handshake.auth.room;
  if (room) {
    socket.join(room);
  }

  connectionHandlers.forEach((x) => x(socket));

  if (room == "app") {
    socket.on('docReady', onDocReady);

    socket.on('widgetState', function(data) {
      serverEmitWidgets('widgetState', data);
    });
  }

  if (room == "widget") {
    socket.on('widget', function(data) {
      serverEmitApp('widget', data);
    });
  }
}

// Security improvements: allow requests only from local origin

function isAllowedOrigin(origin) {
  return origin == undefined;
}

function isAllowedHost(host) {
  if (!host) return false;
  let hostname;
  try {
    hostname = new URL('http://' + host).hostname.toLowerCase();
  } catch {
    return false;
  }
  hostname = hostname.replace(/^\[/, '').replace(/\]$/, ''); // [::1] -> ::1
  if (hostname == 'localhost' || hostname.endsWith('.local')) return true; // mDNS name, e.g. mypc.local
  if (net.isIP(hostname)) return true; // 127.0.0.1, 192.168.x.x from the phone
  return !hostname.includes('.'); // bare computer name
}

function isAllowedRequest(req) {
  return isAllowedHost(req.headers.host) && isAllowedOrigin(req.headers.origin);
}

function allowServerRequest(req, callback) {
  return callback(null, isAllowedRequest(req));
}

function checkRequestOrigin(req, res, next) {
  if (isAllowedRequest(req)) {
    res.header("Access-Control-Allow-Origin", req.headers.origin);
    res.header("Access-Control-Allow-Headers", "Origin, X-Requested-With, Content-Type, Accept");
    res.header("Access-Control-Allow-Private-Network", "true");
  } else {
    return res.status(403).send('Forbidden');
  }
  next();
}

function httpServerSuccess() {
  debug_log('http:  listening on:' + ip.address() + ":" + config.webPort);
}

function httpServerError(error) {
  // If unable to start (port in use) - try next port in array from config.nextWebPort()
  console.error(error.message);
  const nextWebPort = config.nextWebPort();
  if (typeof nextWebPort == "number") {
    httpServer.listen(nextWebPort, '0.0.0.0');
  }
}

function updateWidgetCount() {
  status.misc.widgetCount = io.of("/").adapter.rooms.get("widget")?.size || 0;
}

function initServer() {
  app.use(express.static(path.join(rootDir, "app")));

  httpServer = http.Server(app).listen(config.webPort, '0.0.0.0', httpServerSuccess).on('error', httpServerError);
  io.attach(httpServer);

// eslint-disable-next-line no-warning-comments
/* Disable HTTPS, since the keys are out of date. It is not practical for a software with infrequent releases to use keys
that expire in 3 months. Besides, the private keys are included in the open source so there is no real security

  //Note when renewing Convert zerossl cert first `openssl.exe rsa -in domain-key.key -out domain-key.key`
  // fix error:    App threw an error during load
  //               Error: error:06000066:public key routines:OPENSSL_internal:DECODE_ERROR

  const httpsOptions = {
    key: fs.readFileSync(path.join(rootDir, 'privkey1.pem')),
    cert: fs.readFileSync(path.join(rootDir, 'fullchain1.pem'))
  };

  const httpsSrever = https.createServer(httpsOptions, app).listen(3001, function() {
    console.log("SUCCESS HTTPS");
    debug_log('https: listening on:' + ip.address() + ":3001");
  });
  io.attach(httpsSrever);
*/

  io.on('connection', onConnection);
  io.of("/").adapter.on('join-room', updateWidgetCount);
  io.of("/").adapter.on('leave-room', updateWidgetCount);
}

function serverEmit(event, data) {
  io.sockets.emit(event, data);
}

function serverEmitApp(event, data) {
  io.to('app').emit(event, data);
}

function serverEmitWidgets(event, data) {
  io.to('widget').emit(event, data);
}

function serverEmitOutput(data) {
  io.sockets.emit('data', data);
}

export {
  app,
  serverEmit,
  serverEmitApp,
  serverEmitWidgets,
  serverEmitOutput,
  addConnectionHandler,
  removeConnectionHandler,
  addDocReadyHandler,
  removeDocReadyHandler,
  initServer,
};

"use strict";

var commonWidgetState = {
  hasJob: false,
  jobStarting: false,
  timeRemaining: "",
  progress: 0,
  probeState: 0, // 0 - closed, 1 - opened, 2 - probe confirmed
  probeMode: "auto", // auto, xyz, xzero, yzero, zzero, zplate
  probeResult: 0, // 0 - none, 1 - success, 2 - no contact, 3 - error
  showRotaryControls: false,
  grblParams: {}, // $20, $22, $110, $111, $112, $113
  limits: {}, // computeMachineLimits()
  limits1: {}, // computeMachineLimits(1)
  jogDownModifier: 100,
  disableZDist100: false,
  disableZCont: false,
  forceSoftLimits: false,
  jobWarningTag: "",
};

var widgetBroadcastPending = false;
var jobWarningIgnoreCallback;
var jobWarningAbortCallback;

function jogWidget() {
  // new QRCode(document.getElementById('qrcode'), "http://jindo.dev.naver.com/collie");

  $('#jogip').html("http://" + laststatus.driver.ipaddress + ":" + serverPort)
  $('#qrcode').empty();

  new QRCode("qrcode", {
    text: "http://" + laststatus.driver.ipaddress + ":" + serverPort,
    width: 128,
    height: 128,
    colorDark: "#000000",
    colorLight: "#ffffff",
    correctLevel: QRCode.CorrectLevel.H
  });

  Metro.dialog.open('#jogWidgetDialog');
}

function updateWidgetState(data, transient) {
  // gather global state
  commonWidgetState.probeMode = probemode.mode;

  commonWidgetState.grblParams.$20 = grblParams.$20;
  commonWidgetState.grblParams.$22 = grblParams.$22;
  commonWidgetState.grblParams.$110 = grblParams.$110;
  commonWidgetState.grblParams.$111 = grblParams.$111;
  commonWidgetState.grblParams.$112 = grblParams.$112;
  commonWidgetState.grblParams.$113 = grblParams.$113;

  commonWidgetState.disableZDist100 = disableZDist100;
  commonWidgetState.disableZCont = disableZCont;
  commonWidgetState.jogDownModifier = jogDownModifier;
  commonWidgetState.forceSoftLimits = forceSoftLimits;

  // apply overrides
  if (data) {
    for (const prop in data) {
      commonWidgetState[prop] = data[prop];
    }
  }

  // Don't send transient updates if the last status reports 0 widgets.
  // The count could be out of date, so send all other updates regardless.
  if (transient && laststatus.misc.widgetCount == 0) return;

  // broadcast
  if (!widgetBroadcastPending) {
    widgetBroadcastPending = true;
    setTimeout(function() {
      commonWidgetState.limits = computeMachineLimits(),
      commonWidgetState.limits1 = computeMachineLimits(1),
      socket.emit('widgetState', commonWidgetState);
      widgetBroadcastPending = false;
    }, 0);
  }
}

function jobWarningIgnore() {
  updateWidgetState({jobWarningTag: ""});
  if (jobWarningIgnoreCallback) {
    jobWarningIgnoreCallback();
  }
  jobWarningIgnoreCallback = undefined;
  jobWarningAbortCallback = undefined;
}

function jobWarningAbort() {
  updateWidgetState({jobWarningTag: ""});
  if (jobWarningAbortCallback) {
    jobWarningAbortCallback();
  }
  jobWarningIgnoreCallback = undefined;
  jobWarningAbortCallback = undefined;
}

function handleJobWarnings(tag, onIgnore, onAbort) {
  jobWarningIgnoreCallback = onIgnore;
  jobWarningAbortCallback = onAbort;
  updateWidgetState({jobWarningTag: tag});
  return false;
}

function onWidgetCommand(data) {
  switch (data.command) {
    case 'getState': updateWidgetState(); break;
    case 'run': runJobFile({onJobWarning: handleJobWarnings}); break;
    case 'job:ignore': jobWarningIgnore(); break;
    case 'job:abort': jobWarningAbort(); break;
    case 'probe:open': openProbeDialog(); break;
    case 'probe:close': Metro.dialog.close("#xyzProbeWindow"); break;
    case 'probe:confirm': confirmProbeInPlace(); break;
    case 'probe:run': runProbeNew(); Metro.dialog.close('#xyzProbeWindow'); break;
    case 'probe:dismiss': $('.closeProbeBtn').click(); break;
  }
}

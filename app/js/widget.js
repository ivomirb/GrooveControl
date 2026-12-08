"use strict";

var commonWidgetState = {
  hasJob: false,
  jobStarting: false,
  timeRemaining: "",
  probeState: 0, // 0 - closed, 1 - opened, 2 - probe confirmed
  probeMode: "auto", // auto, xyz, xzero, yzero, zzero, zplate
  probeResult: 0, // 0 - none, 1 - success, 2 - no contact, 3 - error
  showRotaryControls: false,
};

var widgetBroadcastPending = false;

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

function updateWidgetState(data) {
  // gather global state
  commonWidgetState.probeMode = probemode.mode;

  // apply overrides
  if (data) {
    for (const prop in data) {
      commonWidgetState[prop] = data[prop];
    }
  }

  // broadcast
  if (!widgetBroadcastPending) {
    widgetBroadcastPending = true;
    setTimeout(function() {
      socket.emit('widgetState', commonWidgetState);
      widgetBroadcastPending = false;
    }, 0);
  }
}

function onWidgetCommand(data) {
  switch (data.command) {
    case 'getState': updateWidgetState(); break;
    case 'run': runJobFileNoWarnings(); break;
    case 'probe:open': openProbeDialog(); break;
    case 'probe:close': Metro.dialog.close("#xyzProbeWindow"); break;
    case 'probe:confirm': confirmProbeInPlace(); break;
    case 'probe:run': runProbeNew(); Metro.dialog.close('#xyzProbeWindow'); break;
    case 'probe:dissmiss': $('.closeProbeBtn').click(); break;
  }

}

"use strict";

var isJogWidget = true;

var widgetState = {
  hasJob: false,
  jobStarting: false,
  timeRemaining: "",
  progress: 0,
  probeState: 0, // 0 - closed, 1 - opened, 2 - probe confirmed
  probeMode: "auto", // auto, xyz, xzero, yzero, zzero, zplate
  probeResult: 0, // 0 - none, 1 - success, 2 - no contact, 3 - error
  showRotaryControls: false,
  grblParams: {}, // $20, $22, $110, $111, $112, $113
  limits: false, // computeMachineLimits()
  limits1: false, // computeMachineLimits(1)
  jogDownModifier: 100,
  disableZDist100: false,
  disableZCont: false,
  forceSoftLimits: false,
};

function initHoldButton(button, callback) {
  button.addClass('button-hold').prepend(`<span class="hold-progress"></span>`);
  const progress = button.find('.hold-progress');

  let isHolding = false;

  button.on('pointerdown', function(event) {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    if (button.attr('disabled')) return;

    isHolding = true;
    progress.stop(true).animate({height: '100%'}, 500, 'linear', function() {
      isHolding = false;
      progress.stop(true).css({ height: '0%' });
      callback();
    });
  });

  button.on('pointerup pointerleave pointercancel', function() {
    isHolding = false;
    progress.stop(true).animate({height: '0%'}, 50,'easeOutExpo');
  });

  button.on("contextmenu", function(event) {
    event.preventDefault();
    if (isHolding) {
      isHolding = false;
      progress.stop(true).animate({height: '0%'}, 50,'easeOutExpo');
      callback();
    }
  });
}

function widgetDocReady() {
  const iOS = !!navigator.platform && /iPad|iPhone|iPod/.test(navigator.platform);

/*  if (!iOS) {
    Metro.dialog.create({
      title: "Fullscreen View",
      content: "<div>Would you like to view Jog in Fullscreen mode?</div>",
      actions: [{
          caption: "Yes",
          cls: "js-dialog-close success",
          onclick: function() {
            openFullscreen()
          }
        },
        {
          caption: "No",
          cls: "js-dialog-close",
          onclick: function() {}
        }
      ]
    });
  }*/

  $('#homeBtn').off('click');
  initHoldButton($('#runBtn'), widgetRunJob);
  initHoldButton($('#resumeBtn'), widgetResumeJob);
  initHoldButton($('#toolStopBtn'), widgetPauseSpindle);
  initHoldButton($('#homeBtn'), smartHome);
}

function widgetSocketReady() {
  socket.on('widgetState', onWidgetState);
  socket.emit('widget', {command: 'getState'});
}

function onWidgetState(data) {
  if (data.timeRemaining != widgetState.timeRemaining) {
    $('#timeRemaining').html(data.timeRemaining);
  }

  if (data.probeState != widgetState.probeState) {
    if (data.probeState != 0 && widgetState.probeState == 0) {
      Metro.dialog.open('#probeDialog');
    }

    if (data.probeState == 0 && widgetState.probeState != 0) {
      Metro.dialog.close('#probeDialog');
    }

    enableViaClass('#probeDlgConfirm', data.probeState != 2);
    enableViaClass('#probeDlgProbe', data.probeState == 2);
  }

  switch (data.probeMode) {
    case "auto": $('#probeDialogMode').html("Automatic"); break;
    case "xyz": $('#probeDialogMode').html("XYZ&nbsp;Zero"); break;
    case "xzero": $('#probeDialogMode').html("X&nbsp;Zero"); break;
    case "yzero": $('#probeDialogMode').html("Y&nbsp;Zero"); break;
    case "zzero": $('#probeDialogMode').html("Z&nbsp;Zero"); break;
    case "zplate": $('#probeDialogMode').html("Z&nbsp;Touch&nbsp;Plate"); break;
    default: $('#probeDialogMode').html(""); break;
  }

  if (data.probeResult != 0) {
    if (widgetState.probeResult == 0) {
      showProbeResult(data.probeResult);
    }
  } else if (widgetState.probeResult != 0) {
    Metro.dialog.close('#probeResultDialog');
  }

  if (data.jobStarting) {
    $('#runBtn').attr('disabled', true);
  }

  const forceLimits = !widgetState.limits;
  $('#progressbar').data('progress').val(data.progress);

  widgetState = data;

  grblParams.$20 = widgetState.grblParams.$20;
  grblParams.$22 = widgetState.grblParams.$22;

  if (grblParams.$110 = widgetState.grblParams.$110 ||
    grblParams.$111 != widgetState.grblParams.$111 ||
    grblParams.$112 != widgetState.grblParams.$112 ||
    grblParams.$113 != widgetState.grblParams.$113) {

    grblParams.$110 = widgetState.grblParams.$110;
    grblParams.$111 = widgetState.grblParams.$111;
    grblParams.$112 = widgetState.grblParams.$112;
    grblParams.$113 = widgetState.grblParams.$113;

    jogOverride($('#jro').data('slider').val());
  }

  if (disableZDist100 != widgetState.disableZDist100 || disableZCont != widgetState.disableZCont) {
    disableZDist100 = widgetState.disableZDist100;
    disableZCont = widgetState.disableZCont;
    evaluateZJogDisable();
  }

  jogDownModifier = widgetState.jogDownModifier;
  forceSoftLimits = widgetState.forceSoftLimits;

  if (forceLimits) {
    updateGotoLimits();
  }
}

function openFullscreen() {
  const elem = document.documentElement;
  if (elem.requestFullscreen) {
    elem.requestFullscreen();
  } else if (elem.mozRequestFullScreen) {
    // Firefox
    elem.mozRequestFullScreen();
  } else if (elem.webkitRequestFullscreen) {
    // Chrome, Safari and Opera
    elem.webkitRequestFullscreen();
  } else if (elem.msRequestFullscreen) {
    // IE/Edge
    elem.msRequestFullscreen();
  }
}

function setJogWidget(val, status) {
  if (val == 0) { // Not Connected Yet
    $('#connectStatus').html("Port: Not Connected");
    $('#disconnectBtn').hide();
    $('#connectBtn').show().attr('disabled', $('#portUSB').val() == "");

    $('#portUSB').parent().show();
    $('#portUSB').parent('.select').addClass('success');
    $('#portUSB').parent('.select').removeClass('alert');

    $('#unlockBtn').attr('disabled', true);
    $('#runBtn').show().attr('disabled', true);
    $('#resumeBtn').hide();
    $('#pauseBtn').hide();
    $('#stopBtn').show().attr('disabled', true);
    $('#toolStopBtn').show().attr('disabled', true);
    $('#grblProbeMenu').show().attr('disabled', true);
    $('#homeBtn').show().attr('disabled', true);
    $('#runview').hide();
    $('#jogview').show();
  }
  else if (val >= 1 && val <= 5) { // Normal operation
    $('#connectStatus').html("Port: Connected");
    $('#connectBtn').hide().attr('disabled', false);
    $('#disconnectBtn').show();

    // Port Dropdown
    $('#portUSB').parent().hide();
    $('#portUSB').parent('.select').removeClass('success')
    $('#portUSB').parent('.select').addClass('alert')
    // Set Port Dropdown to Current Value
    $('#portUSB').val(status.comms.interfaces.activePort);

    const activeJob = val == 3 || val == 4;
    const doorOpen = status.machine.inputs.includes('D');

    $('#unlockBtn').attr('disabled', val != 5);
    $('#runBtn').toggle(val != 3 && val != 4).attr('disabled', doorOpen || !widgetState.hasJob || widgetState.jobStarting || val == 5);
    $('#resumeBtn').toggle(val == 4).attr('disabled', doorOpen);
    $('#pauseBtn').toggle(val == 3).attr('disabled', status.misc.jobStatus == 2);
    $('#stopBtn').show().attr('disabled', !activeJob);
    $('#toolStopBtn').show().attr('disabled', val != 4 || status.machine.overrides.realSpindle == 0);
    $('#grblProbeMenu').show().attr('disabled', val != 2 || status.comms.runStatus != "Idle");
    $('#homeBtn').show().attr('disabled', activeJob || grblParams.$22 == 0 || status.comms.runStatus != "Idle");
    $('#runview').toggle(activeJob);
    $('#jogview').toggle(!activeJob);
  }
}

function widgetRunJob() {
  socket.emit('widget', {command: 'run'});
}

function widgetResumeJob() {
  socket.emit('resume', true);
}

function widgetPauseSpindle() {
  socket.emit('serialInject', String.fromCharCode(0x84));
}

function probeDlgOpen() {
  socket.emit('widget', {command: 'probe:open'});
}

function probeDlgClose() {
  socket.emit('widget', {command: 'probe:close'});
}

function probeDlgConfirm() {
  socket.emit('widget', {command: 'probe:confirm'});
}

function probeDlgProbe() {
  socket.emit('widget', {command: 'probe:run'});
}

function showProbeResult(probeResult) {
  if (probeResult == 1) {
    $('#probeResultTitle').html("<i class='far fa-check-square'></i> Probe Complete");
    $('#probeResultMessage').html("Remove the Probe Clip and Probe Plate before continuing.");
    $('#closeProbeBtn').addClass('success').removeClass('alert');
  } else if (probeResult == 2) {
    $('#probeResultTitle').html("<i class='fas fa-exclamation-triangle'></i> Probe Failed");
    $('#probeResultMessage').html("The probe did not contact the workpiece within the expected travel distance.");
    $('#closeProbeBtn').addClass('alert').removeClass('success');
  } else {
    $('#probeResultTitle').html("<i class='fas fa-exclamation-triangle'></i> Probe Failed");
    $('#probeResultMessage').html("Unexpected error.");
    $('#closeProbeBtn').addClass('alert').removeClass('success');
  }
  Metro.dialog.open('#probeResultDialog');
}

function probeResultClose() {
  socket.emit('widget', {command: 'probe:dismiss'});
}

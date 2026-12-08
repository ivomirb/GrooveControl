"use strict";

var isJogWidget = true;

var widgetState = {
  hasJob: false,
  jobStarting: false,
  timeRemaining: "",
  probeState: 0, // 0 - closed, 1 - opened, 2 - probe confirmed
  probeMode: "auto", // auto, xyz, xzero, yzero, zzero, zplate
  showRotaryControls: false,
};

function initHoldButton(button, callback) {
  const progress = button.find('.hold-progress');

  let isHolding = false;

  button.on('pointerdown', function(event) {
    if (event.button !== 0 && event.pointerType === 'mouse') return;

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

  $('#jro').data('slider').val(100);
}

function widgetSocketReady() {
  socket.on('widgetState', onWidgetState);
  socket.emit('widget', {command: 'getState'});
}

function onWidgetState(data) {
  if (data.timeRemaining != widgetState.timeRemaining) {
    $('#timeRemaining').html(data.timeRemaining);
  }
  widgetState = data;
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

    $('#controlBtnGrp').attr('disabled', true);
    $('#unlockBtn').attr('disabled', true);
    $('#runBtn').show();
    $('#resumeBtn').hide();
    $('#pauseBtn').hide();
    $('#stopBtn').show();
    $('#toolStopBtn').hide();
    $('#homeBtn').show();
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

    $('#controlBtnGrp').attr('disabled', false);
    $('#unlockBtn').attr('disabled', val != 5);
    $('#runBtn').toggle(val != 3 && val != 4).attr('disabled', doorOpen || !widgetState.hasJob || widgetState.jobStarting || val == 5);
    $('#resumeBtn').toggle(val == 4).attr('disabled', doorOpen);
    $('#pauseBtn').toggle(val == 3).attr('disabled', status.misc.jobStatus == 2);
    $('#stopBtn').show().attr('disabled', !activeJob);
    $('#toolStopBtn').toggle(activeJob).attr('disabled', val != 4 || status.machine.overrides.realSpindle == 0);
    $('#homeBtn').show().attr('disabled', activeJob || grblParams.$22 == 0);
    $('#runview').toggle(activeJob);
    $('#jogview').toggle(!activeJob);
  }
}

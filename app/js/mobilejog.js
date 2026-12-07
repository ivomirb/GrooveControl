"use strict";

var isJogWidget = true;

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

  if (!iOS) {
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
  }

  $('#jro').data('slider').val(0);
  initHoldButton($('#runBtn2'), function() {
    const val=$('#jro').data('slider').val();
    $('#jro').data('slider').val(val+1);
  });
}


/* View in fullscreen */
function openFullscreen() {
  const elem = document.documentElement;
  if (elem.requestFullscreen) {
    elem.requestFullscreen();
  } else if (elem.mozRequestFullScreen) {
    /* Firefox */
    elem.mozRequestFullScreen();
  } else if (elem.webkitRequestFullscreen) {
    /* Chrome, Safari and Opera */
    elem.webkitRequestFullscreen();
  } else if (elem.msRequestFullscreen) {
    /* IE/Edge */
    elem.msRequestFullscreen();
  }
}

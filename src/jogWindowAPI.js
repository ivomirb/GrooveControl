// jogWindowAPI.js provides access to the jog window to modules below main.js

export var jogWindowAPI = {};

var windowProgress = 0;

export function jogWindowProgress(progress) {
  progress = Math.round(progress * 100);
  if (windowProgress != progress) {
    const jogWindow = jogWindowAPI.getJogWindow();
    if (jogWindow) {
      jogWindow.setProgressBar(progress / 100);
    }
    windowProgress = progress;
  }
}

export function initJogWindowAPI(getJogWindow, showJogWindow) {
  jogWindowAPI.getJogWindow = getJogWindow;
  jogWindowAPI.showJogWindow = showJogWindow;
}

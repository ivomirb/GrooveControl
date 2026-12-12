const surfacingWizardTemplate = `
    <form>
      <div class="row mb-2">
        <div class="cell-sm-7">
          <div class="row mb-2">
            <label class="cell-sm-6 mt-1">Surfacing Bit Diameter</label>
            <div class="cell-sm-6">
              <input id="surfaceDiameter" type="number" step="any" data-role="input" data-append="mm" data-clear-button="false" data-editable="true" />
            </div>
          </div>

          <div class="row mb-2">
            <label class="cell-sm-6 mt-1">Stepover</label>
            <div class="cell-sm-6">
              <input id="surfaceStepover" type="number" data-role="input" data-append="%" data-clear-button="false" data-editable="true" />
            </div>
          </div>

          <div class="row mb-2">
            <label class="cell-sm-6 mt-1">Feedrate</label>
            <div class="cell-sm-6">
              <input id="surfaceFeedrate" type="number" step="any" data-role="input" data-append="mm/min" data-clear-button="false" data-editable="true" />
            </div>
          </div>

          <div class="row mb-2 pb-2 border-bottom bd-dialog">
            <label class="cell-sm-6 mt-1">Spindle RPM</label>
            <div class="cell-sm-6">
              <input id="surfaceRPM" type="number" data-role="input" data-append="RPM" data-clear-button="false" data-editable="true" />
            </div>
          </div>

          <div class="row mb-2">
            <label class="cell-sm-6 mt-1">Width <small class="dark">(X-Axis)</small><span class="far fa-question-circle ml-1"
              data-tippy-content="The surfaced area will extend in the X dimension from 0 to the specified width in work coordinates"></span>
            </label>
            <div class="cell-sm-6">
              <input id="surfaceX" type="number" step="any" data-role="input" data-append="mm" data-clear-button="false" data-editable="true">
            </div>
          </div>

          <div class="row mb-2">
            <label class="cell-sm-6 mt-1">Length <small class="dark">(Y-Axis)</small><span class="far fa-question-circle ml-1"
              data-tippy-content="The surfaced area will extend in the Y dimension from 0 to the specified length in work coordinates"></span>
            </label>
            <div class="cell-sm-6">
              <input id="surfaceY" type="number" step="any" data-role="input" data-append="mm" data-clear-button="false" data-editable="true">
            </div>
          </div>

          <div class="row mb-2 pb-2 border-bottom bd-dialog">
            <label class="cell-sm-6 mt-1">Tool Limits<span class="far fa-question-circle ml-1"
              data-tippy-content="Use this setting to limit the reach of the tool in relation to the selected area
                <ul>
                  <li><b>Tool Inside Area:</b> The tool will be restricted to stay inside the area. Best used for flattening stock</li>
                  <li><b>Tool Center Inside Area:</b> The tool's center will reach the entire area, extending the cut by the tool's radius.
                    Best used for surfacing the entire spoilboard</li>
                </ul>"></span>
            </label>
            <div class="cell-sm-6">
              <select id="extendRadius" data-role="input" data-clear-button="false">
                <option value="disabled" selected>Tool Inside Area</option>
                <option value="enabled">Tool Center Inside Area</option>
              </select>
            </div>
          </div>

          <div class="row mb-2 pb-2 border-bottom bd-dialog">
            <label class="cell-sm-6 mt-1">Surface Direction</label>
            <div class="cell-sm-6">
              <select id="surfaceDirection" data-role="input" data-clear-button="false">
                <option value="X" selected>Along X-Axis</option>
                <option value="Y">Along Y-Axis</option>
              </select>
            </div>
          </div>

          <div class="row mb-2">
            <label class="cell-sm-6 mb-2 mt-1">Total Cut Depth<span class="far fa-question-circle ml-1"
              data-tippy-content="Enter the total depth to be cut.<br>For a single pass use the same value in <b>Cut Depth per Pass</b>.<br>For multiple passes use a smaller depth per pass value."></span>
            </label>
            <div class="cell-sm-6">
              <input id="surfaceFinalDepth" type="number" step="any" data-role="input" data-append="mm" data-clear-button="false" data-editable="true">
            </div>
          </div>

          <div class="row mb-2 pb-2 border-bottom bd-dialog">
            <label class="cell-sm-6 mt-1">Cut Depth per Pass</label>
            <div class="cell-sm-6">
              <input id="surfaceDepth" type="number" step="any" data-role="input" data-append="mm" data-clear-button="false" data-editable="true">
            </div>
          </div>

          <div class="row mb-2 pb-2 border-bottom bd-dialog">
            <label class="cell-sm-6 mt-1">Enable Coolant/Vacuum<span class="far fa-question-circle ml-1"
              data-tippy-content="Adds the M8 command to turn on the coolant"></span>
            </label>
            <div class="cell-sm-6">
              <select id="surfaceCoolant" data-role="input" data-clear-button="false">
                <option value="enabled" selected>Enabled</option>
                <option value="disabled">Disabled</option>
              </select>
            </div>
          </div>

          <div class="row mb-2 pb-2 border-bottom bd-dialog">
            <label class="cell-sm-6 mt-1">Enable Framing<span class="far fa-question-circle ml-1"
              data-tippy-content="Adds an extra cutting move on both sides to clear the edges"></span>
            </label>
            <div class="cell-sm-6">
              <select id="surfaceFraming" data-role="input" data-clear-button="false">
                <option value="enabled" selected>Enabled</option>
                <option value="disabled">Disabled</option>
              </select>
            </div>
          </div>

        </div>

        <div class="cell-sm-5">
          <small class="dark">NB: make sure your spindle is 100% perpendicular (trammed) to your bed, before running a Surfacing operation. Incorrectly trammed spindles will cause uneven machining of the surface, leading to pitting and
            uneven surface finish
          </small>
          <hr>

          <small class="dark">You can use the Surfacing / Flattening Wizard to
            <ul class="dark">
              <li>Prepare / flatten your spoilboard</li>
              <li>Level off stock</li>
            </ul></small>
          <hr>
          <center>
            <img src="./img/surfacing/wizard1.png" alt="diameter" border="0" style="max-width: calc(100% - 10px); ">
          </center>
        </div>
      </div>
    </form>`

function populateSurfaceToolForm() {
  $('#gcode').empty();

  Metro.dialog.create({
    title: "<i class='fas fa-exchange-alt'></i> Surfacing / Flattening Wizard",
    content: surfacingWizardTemplate,
    toTop: true,
    width: 850,
    clsDialog: 'dark',
    actions: [{
        caption: "Proceed",
        cls: "js-dialog-close success",
        onclick: function() {
          createSurfaceGcode()
        }
      },
      {
        caption: "Cancel",
        cls: "js-dialog-close",
        onclick: function() {}
      }
    ]
  });

  const data = getSettingObject('lastSurfacingTool', {
    surfaceDiameter: 22,
    surfaceStepover: 40,
    surfaceFeedrate: 800,
    surfaceX: 200,
    surfaceY: 300,
    surfaceDepth: 3,
    surfaceFinalDepth: 3,
    surfaceCoolant: "enabled",
    surfaceFraming: "enabled",
    extendRadius: "disabled",
    surfaceRPM: 1000,
    surfaceDirection: "X"
  });

  if (unit == "in") {
    $('#surfaceDiameter').val((data.surfaceDiameter / 25.4).toFixed(3));
    $('#surfaceFeedrate').val((data.surfaceFeedrate / 25.4).toFixed(3));
    $('#surfaceX').val((data.surfaceX / 25.4).toFixed(3));
    $('#surfaceY').val((data.surfaceY / 25.4).toFixed(3));
    $('#surfaceDepth').val((data.surfaceDepth / 25.4).toFixed(3));
    $('#surfaceFinalDepth').val((data.surfaceFinalDepth / 25.4).toFixed(3));

    $('#surfaceDiameter, #surfaceX, #surfaceY, #surfaceDepth, #surfaceFinalDepth').attr('data-append', "inches");
    $('#surfaceFeedrate').attr('data-append', "in/min");
  } else {
    $('#surfaceDiameter').val(data.surfaceDiameter);
    $('#surfaceFeedrate').val(data.surfaceFeedrate);
    $('#surfaceX').val(data.surfaceX);
    $('#surfaceY').val(data.surfaceY);
    $('#surfaceDepth').val(data.surfaceDepth);
    $('#surfaceFinalDepth').val(data.surfaceFinalDepth);
  }

  $('#surfaceStepover').val(data.surfaceStepover);
  $('#surfaceCoolant').val(data.surfaceCoolant);
  $('#surfaceFraming').val(data.surfaceFraming);
  $('#extendRadius').val(data.extendRadius);
  $('#surfaceRPM').val(data.surfaceRPM);
  $('#surfaceDirection').val(data.surfaceDirection);
}

function createSurfaceGcode() {
  let data = {
    surfaceDiameter: parseFloat($('#surfaceDiameter').val()),
    surfaceStepover: parseFloat($('#surfaceStepover').val()),
    surfaceFeedrate: parseFloat($('#surfaceFeedrate').val()),
    surfaceX: parseFloat($('#surfaceX').val()),
    surfaceY: parseFloat($('#surfaceY').val()),
    surfaceDepth: parseFloat($('#surfaceDepth').val()),
    surfaceFinalDepth: parseFloat($('#surfaceFinalDepth').val()),
    surfaceRPM: parseFloat($('#surfaceRPM').val()),
    surfaceCoolant: $('#surfaceCoolant').val(),
    surfaceFraming: $('#surfaceFraming').val(),
    extendRadius: $('#extendRadius').val(),
    surfaceDirection: $('#surfaceDirection').val() // New dropdown value
  };
  if (unit == "in") {
    data.surfaceDiameter = Math.round(data.surfaceDiameter * 25400) / 1000;
    data.surfaceFeedrate = Math.round(data.surfaceFeedrate * 25400) / 1000;
    data.surfaceX = Math.round(data.surfaceX * 25400) / 1000;
    data.surfaceY = Math.round(data.surfaceY * 25400) / 1000;
    data.surfaceDepth = Math.round(data.surfaceDepth * 25400) / 1000;
    data.surfaceFinalDepth = Math.round(data.surfaceFinalDepth * 25400) / 1000;
  }

  if (data.surfaceFinalDepth > data.surfaceDepth) {
    console.log("multipass");
  } else {
    console.log("singlepass");
    data.surfaceFinalDepth = data.surfaceDepth;
  }

  setSettingObject('lastSurfacingTool', data);

  if (data.surfaceDepth <= 0) {
    printLog("<span class='fg-darkRed'>[ Surfacing / Flattening Wizard ] </span><span class='fg-red'>The depth per pass needs to be a positive number</span>");
    activateContentTab('consoletab');
    return;
  }

  let startpoint, endpoint, primaryAxis, secondaryAxis;
  const offsetRadius = data.extendRadius == "enabled" ? 0 : data.surfaceDiameter / 2;
  if (data.surfaceDirection === "X") {
    primaryAxis = "X";
    secondaryAxis = "Y";
    startpoint = {
      primary: 0 + offsetRadius,
      secondary: 0 + offsetRadius
    };
    endpoint = {
      primary: data.surfaceX - offsetRadius,
      secondary: data.surfaceY - offsetRadius
    };
  } else {
    primaryAxis = "Y";
    secondaryAxis = "X";
    startpoint = {
      primary: 0 + offsetRadius,
      secondary: 0 + offsetRadius
    };
    endpoint = {
      primary: data.surfaceY - offsetRadius,
      secondary: data.surfaceX - offsetRadius
    };
  }

  let lineOver = data.surfaceDiameter * (data.surfaceStepover / 100);

  // add extra line if necessary to cover the entire area
  const totalDistance = endpoint.secondary - startpoint.secondary;
  let lines = Math.floor(totalDistance / lineOver) + 1;
  if (totalDistance - (lines-1) * lineOver > 0.01)
  {
    lineOver = totalDistance / lines;
    lines = lines + 1;
  }

  let gcode =
    `; Surfacing / Flattening Operation
; Endmill Diameter: ` + data.surfaceDiameter + `mm
; Stepover: ` + data.surfaceStepover + `%, Feedrate: ` + data.surfaceFeedrate + `mm/min
; ` + primaryAxis + `: ` + data['surface' + primaryAxis] +  `, ` + secondaryAxis + `: ` + data['surface' + secondaryAxis] + `, Z: ` + data.surfaceDepth + `
G54; Work Coordinates
G21; mm-mode
G90; Absolute Positioning
M3 S` + data.surfaceRPM + `; Spindle On
`;

  if (data.surfaceCoolant == "enabled") {
    gcode += `M8 ;  Coolant On
`;
  }

  gcode += `G4 P1.8; Wait for spindle to come up to speed
G0 Z10 ; Move to Safe Height
G0 ` + primaryAxis + `0 ` + secondaryAxis + `0; Move to origin position
G1 F` +
    data.surfaceFeedrate + ` ; Set feedrate\n`;

  // MULTIPASS
  for (let depth = data.surfaceDepth; depth < data.surfaceFinalDepth + data.surfaceDepth; depth += data.surfaceDepth) {
    const zval = -Math.min(depth, data.surfaceFinalDepth);

    gcode += `\nG0 ` + primaryAxis + startpoint.primary.toFixed(4) + ` ` + secondaryAxis + startpoint.secondary.toFixed(4) + ` Z10 ; Move to start Position
`;
    gcode += `G1 ` + primaryAxis + startpoint.primary.toFixed(4) + ` ` + secondaryAxis + startpoint.secondary.toFixed(4) + ` Z` + zval + `; Plunge\n`;

    let reverse = false;

    let secondary = startpoint.secondary;
    for (let i = 0; i < lines; i++) {
      if (!reverse) {
        gcode += `G1 ` + secondaryAxis + secondary.toFixed(4) + `\n`;
        gcode += `G1 ` + primaryAxis + startpoint.primary.toFixed(4) + ` ` + secondaryAxis + secondary.toFixed(4) + ` Z` + zval + `\n`;
        gcode += `G1 ` + primaryAxis + endpoint.primary.toFixed(4) + ` ` + secondaryAxis + secondary.toFixed(4) + ` Z` + zval + `\n`;
        reverse = true;
      } else {
        gcode += `G1 ` + secondaryAxis + secondary.toFixed(4) + `\n`;
        gcode += `G1 ` + primaryAxis + endpoint.primary.toFixed(4) + ` ` + secondaryAxis + secondary.toFixed(4) + ` Z` + zval + `\n`;
        gcode += `G1 ` + primaryAxis + startpoint.primary.toFixed(4) + ` ` + secondaryAxis + secondary.toFixed(4) + ` Z` + zval + `\n`;
        reverse = false;
      }
      secondary += lineOver;
    }

    gcode += `G0 Z10; Pass complete, lifting to Z Safe height\n`;

    // Framing Pass
    if (data.surfaceFraming == "enabled") {
      gcode += `; Framing pass\n`;
      gcode += `G0 ` + primaryAxis + startpoint.primary.toFixed(4) + ` ` + secondaryAxis + startpoint.secondary.toFixed(4) + ` Z10\n`; // position at start point
      gcode += `G1 Z` + zval + `\n`; // plunge
      gcode += `G1 ` + primaryAxis + startpoint.primary.toFixed(4) + ` ` + secondaryAxis + endpoint.secondary.toFixed(4) + ` Z` + zval + `\n`; // Cut side
      gcode += `G0 Z10\n`;
      gcode += `G0 ` + primaryAxis + endpoint.primary.toFixed(4) + ` ` + secondaryAxis + endpoint.secondary.toFixed(4) + `\n`; // position at start point
      gcode += `G1 Z` + zval + `\n`; // plunge
      gcode += `G1 ` + primaryAxis + endpoint.primary.toFixed(4) + ` ` + secondaryAxis + startpoint.secondary.toFixed(4) + ` Z` + zval + `\n`; // Cut side
      gcode += `G0 Z10\n`;
      gcode += `G0 ` + primaryAxis + `0 ` + secondaryAxis + `0\n`;
    }
  }

  gcode += `M5 S0\n`;

  if (data.surfaceCoolant == "enabled") {
    gcode += `M9 ;  Coolant Off`;
  }

  editor.session.setValue(gcode);
  parseGcodeInWebWorker(gcode);
  loadedFileName = "Surfacing Job";
  setWindowTitle();
  printLog("<span class='fg-darkRed'>[ Surfacing / Flattening Wizard ] </span><span class='fg-green'>G-code Loaded</span>");
}

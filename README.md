![Groove Control](docs/groove-control-logo.png)

Groove Control is a G-code sender software for CNC machines running Grbl, GrblHAL, and FluidNC.

It is the spiritual successor of the popular OpenBuilds CONTROL software.
It builds on what made the original great - its simple and extremely approachable interface -
and takes it to the next level of polish, safety and usability.

Every feature has been enhanced. Frustrating bugs and quirks have been fixed.

New features like the file history, origin history, a macro manager, a heightmap tool,
and a slick job simulator fit seamlessly into the existing design.

More major features are in the works or planned for future releases.

![Screenshot](docs/screenshot.png)

## Download Groove Control

**Latest version 1.0.3**

> **Windows Installer:** [GrooveControl-Setup-1.0.3.exe](https://github.com/ivomirb/GrooveControl/releases/download/v1.0.3/GrooveControl-Setup-1.0.3.exe)
>
> **Linux amd64 Installer:** [GrooveControl_1.0.1_amd64.deb](https://github.com/ivomirb/GrooveControl/releases/download/v1.0.3/GrooveControl_1.0.1_amd64.deb)
>
> **Linux amd64 AppImage:** [GrooveControl-1.0.3.AppImage](https://github.com/ivomirb/GrooveControl/releases/download/v1.0.3/GrooveControl-1.0.3.AppImage)
>
> **MacOS arm64 Zip:** [GrooveControl-1.0.3-arm64-mac.zip](https://github.com/ivomirb/GrooveControl/releases/download/v1.0.3/GrooveControl-1.0.3-arm64-mac.zip)
>
> **MacOS arm64 Installer:** [GrooveControl-1.0.3-arm64.dmg](https://github.com/ivomirb/GrooveControl/releases/download/v1.0.3/GrooveControl-1.0.3-arm64.dmg)
>
> **MacOS x64 Zip:** [GrooveControl-1.0.3-mac.zip](https://github.com/ivomirb/GrooveControl/releases/download/v1.0.3/GrooveControl-1.0.3-mac.zip)
>
> **MacOS x64 Installer:** [GrooveControl-1.0.3.dmg](https://github.com/ivomirb/GrooveControl/releases/download/v1.0.3/GrooveControl-1.0.3.dmg)

<!-- **Older versions**

See all past versions here: [All Releases](https://github.com/ivomirb/GrooveControl/releases)
-->
**Few things to keep in mind**

* The Windows binaries are signed only with a test certificate, intended to test the GitHub release process.
The certificate is not recognized by Windows. You will get a notification from SmartScreen about untrusted software.
You will need to click on "More Info" and then "Run anyway".<br>
A real certificate is expensive. One will be added in the future for sure, but at this time I can't justify the expense and hassle
until I know that enough people are even going to use it.

* The Mac binaries are not notarized and not well tested. I don't have a Mac to test them.<br>
Chances are everything will work fine, since Groove Control is built on a cross-platform framework.
If you encounter any issues, let me know.

## Changes in Groove Control

Here are the major changes from the original OpenBuilds CONTROL

### Workflow

* **New Feature:** Ability to view and set machine coordinates
* **New Feature:** Stores a history of work origins and allows for rolling back to a previous one
* **New Feature:** While the job is paused, the Tool Off button can stop the spindle. It will resume automatically
* **New Feature:** A new setting to insert a delay for a few seconds after the spindle starts up
* **Improvement:** Corrected the calculations and improved the safety of the "goto zero" buttons
* **Improvement:** More accurate machine limits, compatible with a variety of homing settings for Grbl, GrblHAL and FluidNC
* **Improvement:** The Pause and Stop buttons remain available until the very end of the job
* **Improvement:** The Z jog buttons can be disabled for the largest jog step to prevent accidental plunge
* **Improvement:** A new button to safely cancel a jog move
* **Improvement:** A new setting to hide the controls for the 4th axis if it is supported, but not used
* **Improvement:** The "Recover from line" feature is smarter and more reliable
* **Improvement:** Doesn't reset the "recently homed" status for errors and alerts that don't invalidate the machine position
* **Improvement:** The homing button prevents accidental homing, and has a menu for homing a single axis if the hardware supports it
* **Improvement:** Improved the speed and reliability of the controller detection over USB cable

### User Interface

* **New Feature:** New button to reload the current G-code file or load from a list of recent files
* **Improvement:** Removed the dropdown menu from the Open G-code button to save unnecessary mouse click
* **Improvement:** New dialog for editing all application settings in one place
* **Improvement:** Allow clearing the key assignment in the keyboard shortcut editor
* **Improvement:** The keyboard shortcuts are included in the button tooltips to make them more discoverable
* **Improvement:** New settings to disable the autostart and the tray icon, making it behave like a regular desktop app
* **Improvement:** The auto-update feature asks before downloading the next installer. It can skip a version or could be completely turned off
* **Improvement:** Windows installer setting to control the file associations for G-code file types
* **Improvement:** The dialogs for opening files remember their directory, with separate settings for G-code, macros and Grbl settings
* **Improvement:** The position of the main window is preserved between runs
* **Improvement:** Improved readability for Light and Dark themes
* **Bug Fix:** Fix for dragging sliders with the mouse to their min and max position

### 3D View

* **New Feature:** Added playback controls to the simulation and fixed many bugs
* **Improvement:** Options to hide view elements like the grid, ruler, tool marker, and more
* **Improvement:** Optimized memory usage to allow for loading of larger files
* **Improvement:** Option to rotate the view with the left or middle mouse button
* **Bug Fix:** Updated the 3D view to properly show arcs in the XZ and YZ planes
* **Bug Fix:** Fixed the orbiting controls rotation axis
* **Bug Fix:** Fixed the wrong bounding box for the machine area
* **Bug Fix:** Fixed the grid alignment and sizing
* **Bug Fix:** Fixed GPU memory leaks

### Grbl Settings Editor

* **Improvement:** Added a new option to view only the modified settings, and buttons to revert each change
* **Improvement:** Added more known GrblHAL settings and updated wrong descriptions
* **Improvement:** Added support for a 4th axis in settings $3 and $23
* **Improvement:** The step calculation wizards handle wider selection of hardware and now support the 4th axis setting $103
* **Improvement:** Basic support for FluidNC that shows the configuration file
* **Improvement:** The presets and flashing tools for OpenBuilds hardware have been removed, since it is no longer in production
* **Bug Fix:** Fixed a bug where using the search filter loses all unsaved changes
* **Bug Fix:** Fixed the broken tooltips for the setting descriptions
* **Bug Fix:** Fixed bugs in the backup feature that would corrupt certain settings, especially for GrblHAL

### Surfacing Wizard

* **Improvement:** New option to extend the surfaced area by the tool radius
* **Bug Fix:** Fix for a bug where the last row was sometimes skipped

### Macro Management

* **New Feature:** Added ability to organize macros into groups
* **Improvement:** Added ability to back up all macros to a single file
* **Improvement:** Added ability to create a new macro from existing G-code or JavaScript file
* **Improvement:** Added ability to automatically reload JavaScript macros from external files in development mode
* **Improvement:** Enabled security isolation measures to prevent scripts from accessing the operating system
* **Improvement:** A new 'safe mode' switch to disable auto-start macros

### **New Feature:** Heightmap Tool

* You can generate a heightmap by sampling the surface at multiple points
* The heightmap can then be used to modify the G-code to follow the surface

### Code Improvements

Last but not least, there have been countless improvements to the codebase behind the scenes.
The goal is to improve the readability and maintainability for long-term development.

* Removal of dead, redundant or duplicated code
* Simplification of convoluted logic with better handling of edge cases and race conditions
* Use of safer language practices like strict mode, scoped variables, ECMAScript modules
* Static code analysis using ESLint
* Upgrade to the latest Electron framework

## Useful Macros

The Javascript macros and the open UI architecture of OpenBuilds (as well as Groove) make them easy to extend with custom functionality.

Over the years I have created multiple useful macros.
You can find them in the [Useful Macros folder](UsefulMacros/UsefulMacros.md).

Some are standalone versions of the new Groove features, which can be added to the original OpenBuilds if you don't want to upgrade:

* **Macro manager** - Allows organizing macros into groups, export and import all macros into a single file
* **Heightmap** - Probes the height at points on a grid and modifies the G-code to follow the surface
* **Smart Home** - Prevents accidental homing and allows homing single axis if supported
* **Open File** - Removes the dropdown from the Open G-code button
* **StoreWcs** - Stores the work origin of the last job. This is a simplified version of the new origin history feature
* **Disable Z** - Disables the Z jog buttons for large step sizes (a safety feature)

Others are new features that can be added to either Groove or the original OpenBuilds:

* **Measure Z** - Measures the height of a surface without changing the work zero
* **Find Hole Center** - Fast and precise method for finding the center of a circular or rectangular hole
* **Spindle Delay** - Inserts a short delay after the spindle starts, without using the G4 command. Useful for hardware that has problems with G4.

## Building Groove Control

These steps work for Windows and Linux, and I suspect it is the same for Mac:
* Install a recent version of node js (22 or above should work)
* Install git
* Clone the repo
* Run the command `npm install`
* Run the app locally with the command `node_modules\.bin\electron .`
* Build a package with the command `node_modules\.bin\electron-builder`<br>
  The package will be created in the `dist\` folder.
* Linux may require a few extra steps to adjust ownership and permissions<br>
  `sudo chown root:root node_modules/electron/dist/chrome-sandbox`<br>
  `sudo chmod 4755 node_modules/electron/dist/chrome-sandbox`

## Roadmap

### Version 1.1.0
*Expected end of December '26*

* Add support for a gamepad. Allows you to jog X, Y and Z with the analog sticks. You can assign actions to the gamepad buttons<br><br>
* Add support for large screens. You can pin one or two panels to the right side of the main window. This way you can see 3 things at the same time, for example have the 3d view on the bottom left, the console on the top right, and the G-code editor on the bottom right<br><br>
* A more accurate job duration estimate that is based on the machine's speed and acceleration settings<br><br>
* A new safety feature stops the machine when you exit the app. It avoids leaving the machine moving or the spindle running without anything controlling it

This version will remove the integration with OpenBuilds CAM, since the CAM website is gone. The API that lets the CAM website work with the sender also allows any website to control your machine, which is a gaping security vulnerability. That API is now removed.<br>
Additionally, the CAM connection was the main reason OpenBuilds CONTROL auto-starts on Windows. Groove Control 1.1.0 turns off the autostart and the tray icon by default (on new installs). They can be turned back on from the settings.

### Version 1.2.0
*Expected January-February '27*

This version will add multiple features related to rotary operation. You can view and simulate rotary toolpaths in the 3d view. You can reassign the A axis to X or Y to achieve rotary operation on a 3-axis machine.

The mobile widget will gain many new capabilities, like starting a job, initiate homing, or running the Z probe.

### Version 1.3.0
*Expected mid-2027*

The major new feature planned for this release is support for multi-tool jobs that include the M6 command. The goal is to allow manual tool change or with the assistance of a tool sensor.<br>
It will also help you change tools between jobs while preserving the Z alignment, in case you want to run each tool as a separate job.

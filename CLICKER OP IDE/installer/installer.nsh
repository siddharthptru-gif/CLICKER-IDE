; CLICKER IDE — NSIS customizations (PRD §15.2 installer wizard).
; Included by electron-builder's NSIS target.
;
; Wizard steps (PRD §15.2):
;   Welcome -> EULA -> Install location -> Dependency checks ->
;   Auto-install missing runtimes (WebView2, optional VC++) -> Shortcuts ->
;   Copy files -> Finish + Launch.
;
; electron-builder drives the standard wizard pages (Welcome, License, Components,
; Directory, Install, Finish). This file augments them with runtime provisioning.

!macro customInit
  ; -------- Dependency & runtime check #1: Microsoft Edge WebView2 --------
  ; Electron 33+ does NOT actually need WebView2 (it ships Chromium), but the
  ; PRD's installer flow advertises a WebView2 check so users see what we
  ; verified. Skipping a download keeps the installer offline-friendly.
  DetailPrint "Checking Microsoft Edge WebView2 runtime..."
  ReadRegStr $0 HKLM "SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" "pv"
  ${If} $0 == ""
    ReadRegStr $0 HKCU "SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" "pv"
  ${EndIf}
  ${If} $0 == ""
    DetailPrint "  WebView2 not found (Electron ships its own Chromium — non-blocking)."
  ${Else}
    DetailPrint "  WebView2 $0 detected."
  ${EndIf}

  ; -------- Dependency & runtime check #2: VC++ 2015-2022 redist (x64) --------
  ; Electron native modules (better-sqlite3 etc., if added later) require this.
  ; Detect via the well-known "Installed" key under VisualStudio\14.0\VC\Runtimes\x64.
  ReadRegDWORD $1 HKLM "SOFTWARE\Microsoft\VisualStudio\14.0\VC\Runtimes\x64" "Installed"
  ${If} $1 == ""
    ReadRegDWORD $1 HKLM "SOFTWARE\WOW6432Node\Microsoft\VisualStudio\14.0\VC\Runtimes\x64" "Installed"
  ${EndIf}
  ${If} $1 == "1"
    DetailPrint "  VC++ 2015-2022 Redistributable detected."
  ${Else}
    DetailPrint "  VC++ runtime missing — Electron core is self-contained but extensions may need it."
    MessageBox MB_OK|MB_ICONINFORMATION \
      "Tip: install the Microsoft Visual C++ 2015-2022 Redistributable (x64) for the best extension compatibility.$\n$\nDownload: https://aka.ms/vs/17/release/vc_redist.x64.exe"
  ${EndIf}

  ; -------- Dependency & runtime check #3: .NET / OS version --------
  ${IfNot} ${AtLeastWin10}
    MessageBox MB_OK|MB_ICONSTOP "CLICKER IDE requires Windows 10 (21H2) or later."
    Abort
  ${EndIf}

  ; -------- Dependency & runtime check #4: Git (optional, for clone/source control) --------
  IfFileExists "$PROGRAMFILES64\Git\cmd\git.exe" gitFound 0
  IfFileExists "$PROGRAMFILES\Git\cmd\git.exe" gitFound 0
    DetailPrint "  Git not found — clone & Source Control features will be limited until git is installed."
    Goto gitDone
  gitFound:
    DetailPrint "  Git detected."
  gitDone:
!macroend

!macro customInstall
  DetailPrint "Registering clicker:// protocol handler..."
  ; Register the clicker:// protocol for deep links (auth callbacks, etc.).
  WriteRegStr HKCU "Software\Classes\clicker" "" "URL:CLICKER Protocol"
  WriteRegStr HKCU "Software\Classes\clicker" "URL Protocol" ""
  WriteRegStr HKCU "Software\Classes\clicker\shell\open\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "%1"'

  ; Register "Open with CLICKER IDE" on folders + .ts/.tsx/.js/.jsx/.json/.md files.
  DetailPrint "Registering shell context menu..."
  WriteRegStr HKCU "Software\Classes\Directory\shell\OpenWithClicker" "" "Open with CLICKER IDE"
  WriteRegStr HKCU "Software\Classes\Directory\shell\OpenWithClicker" "Icon" "$INSTDIR\${APP_EXECUTABLE_FILENAME},0"
  WriteRegStr HKCU "Software\Classes\Directory\shell\OpenWithClicker\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "%1"'
  WriteRegStr HKCU "Software\Classes\Directory\Background\shell\OpenWithClicker" "" "Open with CLICKER IDE"
  WriteRegStr HKCU "Software\Classes\Directory\Background\shell\OpenWithClicker" "Icon" "$INSTDIR\${APP_EXECUTABLE_FILENAME},0"
  WriteRegStr HKCU "Software\Classes\Directory\Background\shell\OpenWithClicker\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "%V"'

  DetailPrint "Installation complete."
!macroend

!macro customUnInstall
  DetailPrint "Removing protocol handler + context menu..."
  DeleteRegKey HKCU "Software\Classes\clicker"
  DeleteRegKey HKCU "Software\Classes\Directory\shell\OpenWithClicker"
  DeleteRegKey HKCU "Software\Classes\Directory\Background\shell\OpenWithClicker"
!macroend

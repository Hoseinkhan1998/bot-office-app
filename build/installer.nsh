; Our part of the installer. electron-builder includes this file by its name.

; The words of electron-builder exist in English only, so both languages are set here, after its own.
!pragma warning disable 6030

!macro customHeader
  ; NSIS calls Persian "Farsi", and electron-builder looks for the other name, so the second language is added here
  !insertmacro MUI_LANGUAGE "Farsi"
  LangString appRunning 1033 "Bot Office is open. Click OK to close it.$\r$\nWork that is under way stops cleanly and can be continued later."
  LangString appRunning 1065 "Bot Office باز است. برای بستن آن تأیید را بزنید.$\r$\nکارهای نیمه‌تمام درست متوقف می‌شوند و بعداً می‌توان ادامه‌شان داد."
  LangString appCannotBeClosed 1033 "Bot Office is still open. Please close its window, then click Retry."
  LangString appCannotBeClosed 1065 "Bot Office هنوز باز است. لطفاً پنجره‌اش را ببندید و بعد دوباره تلاش کنید."
  LangString win7Required 1065 "Bot Office به ویندوز ۱۰ یا جدیدتر نیاز دارد."
  LangString win7Required 1033 "Bot Office needs Windows 10 or newer."
  LangString x64WinRequired 1065 "Bot Office به ویندوز ۶۴ بیتی نیاز دارد."
  LangString x64WinRequired 1033 "Bot Office needs 64-bit Windows."
  LangString installing 1033 "Installing Bot Office, please wait..."
  ; the banner writes from left to right, so this line carries its own direction (U+202B and U+202C)
  LangString installing 1065 "${U+202B}در حال نصب Bot Office، لطفاً صبر کنید...${U+202C}"
  LangString appClosing 1033 "Closing Bot Office..."
  LangString appClosing 1065 "در حال بستن Bot Office..."
  LangString areYouSureToUninstall 1033 "Remove Bot Office from this computer?$\r$\n$\r$\nYour office stays: chats, employees, notes and reports are kept in$\r$\n$APPDATA\${PRODUCT_NAME}$\r$\nand are there again when you install Bot Office again. Delete that folder yourself if you do not need them any more. Your projects are not touched."
  LangString areYouSureToUninstall 1065 "Bot Office از این کامپیوتر حذف شود؟$\r$\n$\r$\nدفتر شما می‌ماند: گفت‌وگوها، کارمندها، یادداشت‌ها و گزارش‌ها در این پوشه نگه داشته می‌شوند:$\r$\n$APPDATA\${PRODUCT_NAME}$\r$\nو با نصب دوباره برمی‌گردند. اگر دیگر لازمشان ندارید، خودتان آن پوشه را پاک کنید. به پروژه‌های شما دست زده نمی‌شود."
  LangString decompressionFailed 1033 "The files could not be unpacked. Please start the installer again."
  LangString decompressionFailed 1065 "فایل‌ها باز نشدند. لطفاً نصب‌کننده را دوباره اجرا کنید."
  LangString uninstallFailed 1033 "The older version could not be removed. Please start the installer again."
  LangString uninstallFailed 1065 "نسخهٔ قبلی حذف نشد. لطفاً نصب‌کننده را دوباره اجرا کنید."
!macroend

; On an update electron-builder keeps the shortcuts as they are, also one that points to a program somewhere else. So both are
; written again. One that the user removed from the desktop stays away.
!macro writeShortcut LINK
  CreateShortCut "${LINK}" "$appExe" "" "$appExe" 0 "" "" "${APP_DESCRIPTION}"
  ClearErrors
  WinShell::SetLnkAUMI "${LINK}" "${APP_ID}"
!macroend

; "/NOSTART" ends without starting the app, for tests: it would open the real office of whoever runs them.
!macro customInstall
  !insertmacro writeShortcut "$newStartMenuLink"
  ${If} ${FileExists} "$newDesktopLink"
    !insertmacro writeShortcut "$newDesktopLink"
  ${EndIf}
  ${GetParameters} $R0
  ClearErrors
  ${GetOptions} $R0 "/NOSTART" $R1
  ${IfNot} ${Errors}
    !insertmacro quitSuccess
  ${EndIf}
  ClearErrors
!macroend

; Windows chooses the language. "/LANG=1065" or "/LANG=1033" chooses another one, for tests.
!macro customLanguage
  Push $R0
  Push $R1
  ${GetParameters} $R0
  ClearErrors
  ${GetOptions} $R0 "/LANG=" $R1
  ${IfNot} ${Errors}
    StrCpy $LANGUAGE $R1
  ${EndIf}
  ClearErrors
  Pop $R1
  Pop $R0
!macroend
!macro preInit
  !insertmacro customLanguage
!macroend

; Asks every window of the app in this very folder to close, as a click on its X does. Then the app ends its agents, servers and
; helpers itself. electron-builder's own way kills the processes, looks for them with PowerShell, which may be forbidden, and
; without PowerShell takes every program of the same name for ours.
!macro closeOurWindows
  StrCpy $R1 0
  ${Do}
    FindWindow $R1 "Chrome_WidgetWin_1" "" 0 $R1
    ${If} $R1 == 0
      ${ExitDo}
    ${EndIf}
    StrCpy $R2 0
    StrCpy $R4 ""
    System::Call 'user32::GetWindowThreadProcessId(p R1, *i .R2)'
    System::Call 'kernel32::OpenProcess(i 0x1000, i 0, i R2) p .R3'
    ${If} $R3 != 0
      System::Call 'kernel32::QueryFullProcessImageNameW(p R3, i 0, w .R4, *i ${NSIS_MAX_STRLEN})'
      System::Call 'kernel32::CloseHandle(p R3)'
      ${If} $R4 == "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
        SendMessage $R1 ${WM_CLOSE} 0 0 /TIMEOUT=2000
      ${EndIf}
    ${EndIf}
  ${Loop}
!macroend

; $R0 is 1 while any process of the app still runs: Windows lets nobody write to a program that runs.
!macro isOurAppOpen
  StrCpy $R0 0
  ${If} ${FileExists} "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
    ClearErrors
    FileOpen $R5 "$INSTDIR\${APP_EXECUTABLE_FILENAME}" a
    ${If} ${Errors}
      StrCpy $R0 1
    ${Else}
      FileClose $R5
    ${EndIf}
    ClearErrors
  ${EndIf}
!macroend

!macro customCheckAppRunning
  !insertmacro isOurAppOpen
  ${If} $R0 == 1
    ${If} ${isUpdated}
    ${OrIf} ${Cmd} `MessageBox MB_OKCANCEL|MB_ICONINFORMATION "$(appRunning)" /SD IDOK IDOK`
      DetailPrint "$(appClosing)"
      ${Do}
        !insertmacro closeOurWindows
        ; ending agents and their programs may take a while
        StrCpy $R6 0
        ${Do}
          Sleep 500
          IntOp $R6 $R6 + 1
          !insertmacro isOurAppOpen
          ${If} $R0 == 0
          ${OrIf} $R6 >= 60
            ${ExitDo}
          ${EndIf}
          ; an app that is busy, as right after its start, does not get a request that ran out of time, so it is asked again
          IntOp $R4 $R6 % 6
          ${If} $R4 == 0
            !insertmacro closeOurWindows
          ${EndIf}
        ${Loop}
        ${If} $R0 == 0
          ${ExitDo}
        ${EndIf}
        ${IfNot} ${Cmd} `MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$(appCannotBeClosed)" /SD IDCANCEL IDRETRY`
          SetErrorLevel 2
          Quit
        ${EndIf}
      ${Loop}
    ${Else}
      SetErrorLevel 2
      Quit
    ${EndIf}
  ${EndIf}
!macroend

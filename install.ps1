# Installs Bot Office for the current user. No administrator rights are needed.
#   irm https://raw.githubusercontent.com/Hoseinkhan1998/bot-office-app/main/install.ps1 | iex
#
# It loads the installer of the latest release from GitHub into a new temporary folder, compares its SHA-256 with the list of the
# release, starts it, and removes the folder. It changes no setting and no protection of Windows.
# For tests: & ([scriptblock]::Create((Get-Content -Raw install.ps1))) -TestServer http://127.0.0.1:8000
param([string]$TestServer)

function Install-BotOffice([string]$TestServer) {
    $ErrorActionPreference = 'Stop'
    $ProgressPreference = 'SilentlyContinue'   # Windows PowerShell loads many times slower while it draws a progress bar
    $page = 'https://github.com/Hoseinkhan1998/bot-office-app/releases'
    $name = 'Bot-Office-Setup'
    if ($TestServer) {
        if ($TestServer -notmatch '^http://127\.0\.0\.1:\d+$') { Write-Host 'The test server must be on this computer.'; return }
        $page = "$TestServer/releases"
        $name = 'Bot-Office-Check-Setup'
    }

    # the architecture of Windows itself, also when this PowerShell is a 32-bit one
    $machine = if ($env:PROCESSOR_ARCHITEW6432) { $env:PROCESSOR_ARCHITEW6432 } else { $env:PROCESSOR_ARCHITECTURE }
    if ([Environment]::OSVersion.Platform -ne 'Win32NT' -or [Environment]::OSVersion.Version.Major -lt 10 -or $machine -ne 'AMD64') {
        Write-Host 'Bot Office needs 64-bit Windows 10 or 11. Nothing was changed.'
        return
    }

    $folder = Join-Path ([IO.Path]::GetTempPath()) ('bot-office-' + [Guid]::NewGuid().ToString('N'))
    $before = [Net.ServicePointManager]::SecurityProtocol
    try {
        # Windows PowerShell 5.1 does not always offer TLS 1.2 by itself; this holds for this window only and is put back below
        if ($before -ne 0) { [Net.ServicePointManager]::SecurityProtocol = $before -bor [Net.SecurityProtocolType]::Tls12 }
        New-Item -ItemType Directory -Path $folder | Out-Null

        Write-Host 'Looking for the latest version of Bot Office...'
        $list = Join-Path $folder 'SHA256SUMS.txt'
        try { Invoke-WebRequest -UseBasicParsing -Uri "$page/latest/download/SHA256SUMS.txt" -OutFile $list }
        catch {
            if ($_.Exception.Response -and [int]$_.Exception.Response.StatusCode -eq 404) {
                Write-Host "The latest release has no list of hashes, so it cannot be checked here. Nothing was installed. Download it by hand: $page"
            } else { Write-Host "GitHub could not be reached. Nothing was installed. Try again later, or see $page" }
            return
        }

        # one line: the hash, two signs, and the name of the installer, which also says the version
        $found = @(Get-Content -LiteralPath $list | Where-Object { $_ -match "^([0-9a-fA-F]{64}) [ *]($name-(\d+\.\d+\.\d+(?:-beta\.\d+)?)\.exe)$" })
        if ($found.Count -ne 1 -or $found[0] -notmatch "^([0-9a-fA-F]{64}) [ *]($name-(.+)\.exe)$") {
            Write-Host "The list of hashes could not be read. Nothing was installed. See $page"
            return
        }
        $hash, $file, $version = $Matches[1], $Matches[2], $Matches[3]

        Write-Host "Loading Bot Office $version (about 125 MB)..."
        $installer = Join-Path $folder $file
        try { Invoke-WebRequest -UseBasicParsing -Uri "$page/download/v$version/$file" -OutFile $installer }
        catch { Write-Host "The download did not finish. Nothing was installed. Try again later, or see $page"; return }

        if ((Get-FileHash -LiteralPath $installer -Algorithm SHA256).Hash -ne $hash) {
            Write-Host 'The downloaded file is not the one of the release, so it was deleted. Nothing was installed.'
            return
        }

        Write-Host 'The file is the one of the release. Starting the installer...'
        # -Wait would also wait for the app that the installer opens
        try { $run = Start-Process -FilePath $installer -PassThru; $null = $run.Handle; $run.WaitForExit() }
        catch { Write-Host "Windows did not let the installer start. Nothing was installed. More about this: $page"; return }
        if ($run.ExitCode -eq 0) { Write-Host "Bot Office $version is installed." } else { Write-Host "The installer ended without finishing (code $($run.ExitCode))." }
    }
    catch { Write-Host "This did not work: $($_.Exception.Message)" }
    finally {
        [Net.ServicePointManager]::SecurityProtocol = $before
        if (Test-Path -LiteralPath $folder) { Remove-Item -LiteralPath $folder -Recurse -Force -ErrorAction SilentlyContinue }
    }
}

Install-BotOffice $TestServer

# Takes a picture of a whole window with the pages that lie above it, also while other windows cover it.
# Usage: powershell -File scripts/window-shot.ps1 <process id> <file.png>
param([int]$id, [string]$file)
Add-Type -AssemblyName System.Drawing
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class Shot {
  public struct Box { public int A, B, C, D; }
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr window, IntPtr target, uint flags);
  [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr window, out Box box);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
}
'@
[void][Shot]::SetProcessDPIAware()
$window = (Get-Process -Id $id).MainWindowHandle
$box = New-Object Shot+Box
[void][Shot]::GetClientRect($window, [ref]$box)
$picture = New-Object Drawing.Bitmap $box.C, $box.D
$drawing = [Drawing.Graphics]::FromImage($picture)
$target = $drawing.GetHdc()
# 1: the inside of the window only, 2: also what the graphics card draws
[void][Shot]::PrintWindow($window, $target, 3)
$drawing.ReleaseHdc($target)
$picture.Save($file)

# A picture of one window of a program, by the id of its process, also when something lies over it. For the installer.
param([int]$Id, [string]$File)
Add-Type -AssemblyName System.Drawing
Add-Type @'
using System; using System.Runtime.InteropServices; using System.Text; using System.Collections.Generic;
public static class W {
  delegate bool P(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(P p, IntPtr l);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out int id);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out R r);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr dc, uint f);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);
  public static bool Rtl(IntPtr h) { return (GetWindowLong(h, -20) & 0x400000) != 0; }
  public struct R { public int L, T, Rr, B; }
  public static List<IntPtr> Of(int id) { var all = new List<IntPtr>(); EnumWindows((h, l) => { int p; GetWindowThreadProcessId(h, out p); R r; if (p == id && IsWindowVisible(h) && GetWindowRect(h, out r) && r.Rr - r.L > 60 && r.B - r.T > 30) all.Add(h); return true; }, IntPtr.Zero); return all; }
}
'@
[void][W]::SetProcessDPIAware()
for ($i = 0; $i -lt 100; $i++) { $all = [W]::Of($Id); if ($all.Count) { break }; Start-Sleep -Milliseconds 50 }
Start-Sleep -Milliseconds 350
foreach ($h in [W]::Of($Id)) {
  $r = New-Object W+R; [void][W]::GetWindowRect($h, [ref]$r)
  $b = New-Object Drawing.Bitmap ($r.Rr - $r.L), ($r.B - $r.T)
  $g = [Drawing.Graphics]::FromImage($b)
  # a window that is laid out from right to left comes out mirrored from PrintWindow, so it is taken from the screen
  if ([W]::Rtl($h)) { [void][W]::SetForegroundWindow($h); Start-Sleep -Milliseconds 300; $g.CopyFromScreen($r.L, $r.T, 0, 0, $b.Size) } else { $dc = $g.GetHdc(); [void][W]::PrintWindow($h, $dc, 2); $g.ReleaseHdc($dc) }
  $g.Dispose()
  $b.Save($File); "$($b.Width)x$($b.Height)"; break
}

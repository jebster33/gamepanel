# Windows-only diagnostics for test/smoke.js: for every process whose program
# lives under the given server folder, list its windows (a stuck error dialog
# shows up here with its text) and read what it printed into its own console
# window, which a game may write to instead of stdout or its log file.
#
#   pwsh -NoProfile -File test/win-diag.ps1 -Dir C:\path\to\server
param([Parameter(Mandatory = $true)][string]$Dir)

$ErrorActionPreference = 'Continue'

Add-Type -TypeDefinition @'
using System;
using System.Text;
using System.Collections.Generic;
using System.Runtime.InteropServices;

public static class GpWinDiag {
  delegate bool EnumProc(IntPtr hwnd, IntPtr lParam);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc cb, IntPtr lParam);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr parent, EnumProc cb, IntPtr lParam);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint pid);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowTextW(IntPtr hwnd, StringBuilder text, int max);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassNameW(IntPtr hwnd, StringBuilder text, int max);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);

  [DllImport("kernel32.dll", SetLastError = true)] static extern bool FreeConsole();
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool AttachConsole(uint pid);
  [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
  static extern IntPtr CreateFileW(string name, uint access, uint share, IntPtr sec, uint disposition, uint flags, IntPtr template);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool CloseHandle(IntPtr h);
  [DllImport("kernel32.dll", SetLastError = true)] static extern bool GetConsoleScreenBufferInfo(IntPtr h, out Csbi info);
  [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
  static extern bool ReadConsoleOutputCharacterW(IntPtr h, StringBuilder buffer, uint length, Coord at, out uint read);

  [StructLayout(LayoutKind.Sequential)] public struct Coord { public short X; public short Y; }
  [StructLayout(LayoutKind.Sequential)] public struct Rect16 { public short Left; public short Top; public short Right; public short Bottom; }
  [StructLayout(LayoutKind.Sequential)] public struct Csbi { public Coord Size; public Coord Cursor; public ushort Attributes; public Rect16 Window; public Coord MaxSize; }

  static string Text(IntPtr hwnd) { var sb = new StringBuilder(1024); GetWindowTextW(hwnd, sb, sb.Capacity); return sb.ToString(); }
  static string Class(IntPtr hwnd) { var sb = new StringBuilder(256); GetClassNameW(hwnd, sb, sb.Capacity); return sb.ToString(); }

  public static string Windows(uint pid) {
    var outText = new StringBuilder();
    EnumWindows((hwnd, l) => {
      uint owner; GetWindowThreadProcessId(hwnd, out owner);
      if (owner != pid) return true;
      outText.AppendLine(string.Format("  window [{0}] visible={1} \"{2}\"", Class(hwnd), IsWindowVisible(hwnd), Text(hwnd)));
      EnumChildWindows(hwnd, (child, l2) => {
        var t = Text(child);
        if (t.Length > 0) outText.AppendLine(string.Format("    child [{0}] \"{1}\"", Class(child), t.Replace("\r", " ").Replace("\n", " ")));
        return true;
      }, IntPtr.Zero);
      return true;
    }, IntPtr.Zero);
    return outText.Length > 0 ? outText.ToString() : "  (no windows)\n";
  }

  public static string ConsoleText(uint pid) {
    FreeConsole();
    if (!AttachConsole(pid)) return "  (no console to attach to: error " + Marshal.GetLastWin32Error() + ")\n";
    IntPtr h = IntPtr.Zero;
    try {
      h = CreateFileW("CONOUT$", 0xC0000000, 3, IntPtr.Zero, 3, 0, IntPtr.Zero);
      Csbi info;
      if (!GetConsoleScreenBufferInfo(h, out info)) return "  (cannot read the console: error " + Marshal.GetLastWin32Error() + ")\n";
      var lines = new List<string>();
      int last = Math.Max(info.Cursor.Y, info.Window.Bottom);
      for (short y = 0; y <= last && y < info.Size.Y; y++) {
        var sb = new StringBuilder(info.Size.X + 1);
        uint read;
        var at = new Coord(); at.X = 0; at.Y = y;
        if (ReadConsoleOutputCharacterW(h, sb, (uint)info.Size.X, at, out read)) lines.Add(sb.ToString(0, (int)Math.Min(read, (uint)sb.Length)).TrimEnd());
      }
      while (lines.Count > 0 && lines[lines.Count - 1].Length == 0) lines.RemoveAt(lines.Count - 1);
      int from = Math.Max(0, lines.Count - 80);
      var outText = new StringBuilder();
      outText.AppendLine(string.Format("  (console buffer {0}x{1}, showing lines {2}-{3})", info.Size.X, info.Size.Y, from, lines.Count));
      for (int i = from; i < lines.Count; i++) outText.AppendLine("  | " + lines[i]);
      return outText.ToString();
    } finally {
      if (h != IntPtr.Zero) CloseHandle(h);
      FreeConsole();
    }
  }
}
'@

$root = (Resolve-Path -LiteralPath $Dir).Path.TrimEnd('\') + '\'
$procs = Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -and $_.ExecutablePath.StartsWith($root, [StringComparison]::OrdinalIgnoreCase) }
if (-not $procs) { Write-Output "  (no process running from $root)"; exit 0 }
foreach ($p in $procs) {
  $pid32 = [uint32]$p.ProcessId
  Write-Output ("process {0} pid {1}: {2}" -f $p.Name, $p.ProcessId, $p.CommandLine)
  Write-Output ([GpWinDiag]::Windows($pid32))
  Write-Output ([GpWinDiag]::ConsoleText($pid32))
}

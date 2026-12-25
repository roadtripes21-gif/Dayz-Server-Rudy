# TEMPORARY (never merged). Studio in a window of its own, the way the owner has it, so that Ctrl+C and the cross of that window can be tried for real.
#   hold : opens the window (what runs in it is in the WINDOW_ variables), prints "PID n", waits for it to end, prints "EXIT code"
#   send : reads "ctrlc n" or "close n" from standard input and does that to the window of process n
param([string]$Do)
$ErrorActionPreference = 'Stop'
function Say($text) { [Console]::Out.WriteLine($text); [Console]::Out.Flush() }
Add-Type @'
using System; using System.Runtime.InteropServices;
public static class K {
  [DllImport("kernel32.dll", SetLastError=true)] public static extern bool FreeConsole();
  [DllImport("kernel32.dll", SetLastError=true)] public static extern bool AttachConsole(uint pid);
  [DllImport("kernel32.dll", SetLastError=true)] public static extern bool SetConsoleCtrlHandler(IntPtr handler, bool add);
  [DllImport("kernel32.dll", SetLastError=true)] public static extern bool GenerateConsoleCtrlEvent(uint what, uint group);
  [DllImport("kernel32.dll")] public static extern IntPtr GetConsoleWindow();
  [DllImport("user32.dll", SetLastError=true)] public static extern bool PostMessage(IntPtr window, uint message, IntPtr a, IntPtr b);
}
'@
if ($Do -eq 'hold') {
  # the ordinary console window, not Windows Terminal: only that one has a window of its own that a script can close
  New-Item -Path 'HKCU:\Console\%%Startup' -Force | Out-Null
  foreach ($n in 'DelegationConsole', 'DelegationTerminal') { Set-ItemProperty -Path 'HKCU:\Console\%%Startup' -Name $n -Value '{B23D10C0-E52E-411E-9D5B-C09FDF709C7D}' }
  [K]::SetConsoleCtrlHandler([IntPtr]::Zero, $false) | Out-Null # "do not listen to Ctrl+C" would be handed on to the window
  $p = Start-Process -FilePath $env:WINDOW_PROGRAM -ArgumentList $env:WINDOW_ARGS -WorkingDirectory $env:WINDOW_FOLDER -PassThru -RedirectStandardOutput $env:WINDOW_LOG -RedirectStandardError "$($env:WINDOW_LOG).err"
  $null = $p.Handle # keeps the exit code readable
  Say "PID $($p.Id)"
  $p.WaitForExit(); Say "EXIT $($p.ExitCode)"
} else {
  Say 'READY'
  while ($line = [Console]::In.ReadLine()) {
    $what, $id = $line.Split(' '); $e = 0
    [K]::FreeConsole() | Out-Null
    if (-not [K]::AttachConsole([uint32]$id)) { Say "FAILED attach $([Runtime.InteropServices.Marshal]::GetLastWin32Error())"; continue }
    if ($what -eq 'ctrlc') {
      [K]::SetConsoleCtrlHandler([IntPtr]::Zero, $true) | Out-Null
      $ok = [K]::GenerateConsoleCtrlEvent(0, 0); $e = [Runtime.InteropServices.Marshal]::GetLastWin32Error()
      Start-Sleep -Milliseconds 300; [K]::FreeConsole() | Out-Null
    } else {
      $w = [K]::GetConsoleWindow(); [K]::FreeConsole() | Out-Null
      $ok = ($w -ne [IntPtr]::Zero) -and [K]::PostMessage($w, 0x10, [IntPtr]::Zero, [IntPtr]::Zero); $e = [Runtime.InteropServices.Marshal]::GetLastWin32Error()
    }
    if ($ok) { Say "SENT $what" } else { Say "FAILED $what $e" }
  }
}

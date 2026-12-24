# The Google key of Vote Watch lives in Windows Credential Manager
# (Control Panel > Credential Manager > Windows Credentials > VoteWatch/gmail).
# Only your Windows account on this PC can read it. No file holds it.
#   keys.ps1 -Status   says if a key is saved (it never shows the key)
#   keys.ps1 -Remove   deletes the key
#   keys.ps1 -Save     used by connect-gmail.cmd (takes the key from its input)
param([switch]$Save, [switch]$Status, [switch]$Remove)
$KeyName = if ($env:VOTE_WATCH_KEY_NAME) { $env:VOTE_WATCH_KEY_NAME } else { "VoteWatch/gmail" }

if (-not ("VoteWatch.Cred" -as [type])) {
  Add-Type -TypeDefinition @'
using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Text;
namespace VoteWatch {
  public static class Cred {
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct CREDENTIAL {
      public uint Flags; public uint Type; public string TargetName; public string Comment;
      public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten;
      public uint BlobSize; public IntPtr Blob; public uint Persist; public uint AttributeCount; public IntPtr Attributes;
      public string TargetAlias; public string UserName;
    }
    [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool CredWriteW(ref CREDENTIAL c, uint flags);
    [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool CredReadW(string target, uint type, uint flags, out IntPtr c);
    [DllImport("advapi32.dll", CharSet = CharSet.Unicode, SetLastError = true)] static extern bool CredDeleteW(string target, uint type, uint flags);
    [DllImport("advapi32.dll")] static extern void CredFree(IntPtr c);
    const int NotFound = 1168;
    // Type 1 = a program's own secret. Persist 2 = stays on this PC and is never copied to other PCs.
    public static void Save(string target, string user, string secret) {
      byte[] b = Encoding.UTF8.GetBytes(secret);
      if (b.Length > 2560) throw new ArgumentException("The key is too long.");
      IntPtr p = Marshal.AllocHGlobal(b.Length);
      try {
        Marshal.Copy(b, 0, p, b.Length);
        CREDENTIAL c = new CREDENTIAL();
        c.Type = 1; c.TargetName = target; c.UserName = user; c.Blob = p; c.BlobSize = (uint)b.Length; c.Persist = 2; c.Comment = "Google key of Vote Watch";
        if (!CredWriteW(ref c, 0)) throw new Win32Exception(Marshal.GetLastWin32Error());
      } finally { for (int i = 0; i < b.Length; i++) Marshal.WriteByte(p, i, 0); Marshal.FreeHGlobal(p); }
    }
    public static string Read(string target) {
      IntPtr p;
      if (!CredReadW(target, 1, 0, out p)) { int e = Marshal.GetLastWin32Error(); if (e == NotFound) return null; throw new Win32Exception(e); }
      try {
        CREDENTIAL c = (CREDENTIAL)Marshal.PtrToStructure(p, typeof(CREDENTIAL));
        byte[] b = new byte[c.BlobSize]; Marshal.Copy(c.Blob, b, 0, b.Length); return Encoding.UTF8.GetString(b);
      } finally { CredFree(p); }
    }
    public static bool Delete(string target) { return CredDeleteW(target, 1, 0); }
  }
}
'@
}
function Read-Keys { [VoteWatch.Cred]::Read($KeyName) }

if ($Save) {
  try {
    $text = [Console]::In.ReadToEnd().Trim()
    $k = $text | ConvertFrom-Json
    if (-not ($k.client_id -and $k.client_secret -and $k.refresh_token -and $k.address)) { throw "the key is not complete." }
    [VoteWatch.Cred]::Save($KeyName, $k.address, $text)
    if ((Read-Keys) -cne $text) { throw "Windows gave back something else." }
    Write-Output "saved"; exit 0
  } catch { [Console]::Error.WriteLine($_.Exception.Message); exit 1 }
}
if ($Remove) { if ([VoteWatch.Cred]::Delete($KeyName)) { Write-Output "The key is deleted." } else { Write-Output "There was no key." }; exit 0 }
if ($Status) { $t = Read-Keys; if ($t) { Write-Output ("A key is saved for " + ($t | ConvertFrom-Json).address + ".") } else { Write-Output "No key is saved." }; exit 0 }

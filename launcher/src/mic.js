// Gage « Micro coupé » : tous les micros de la victime sont coupés dans Windows pendant 2 minutes
// (comme la case « Muet » des paramètres son) : Discord, le jeu… ne reçoivent plus que du silence.
// Ce réglage-là est gardé par Windows même après un redémarrage : l'état d'origine de chaque micro est
// donc mémorisé, et remis à la fin du gage, avant de quitter, ou au prochain démarrage du launcher.
const { ps, psString, timedEffect } = require('./effect');

const DURATION_MS = 2 * 60000;

// API Core Audio (COM) : liste des micros actifs et leur case « Muet »
const TYPES = `
Add-Type -TypeDefinition @'
using System; using System.Text; using System.Runtime.InteropServices;
[ComImport, Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IAudioEndpointVolume {
  int RegisterControlChangeNotify(IntPtr n); int UnregisterControlChangeNotify(IntPtr n); int GetChannelCount(out uint c);
  int SetMasterVolumeLevel(float l, ref Guid g); int SetMasterVolumeLevelScalar(float l, ref Guid g);
  int GetMasterVolumeLevel(out float l); int GetMasterVolumeLevelScalar(out float l);
  int SetChannelVolumeLevel(uint c, float l, ref Guid g); int SetChannelVolumeLevelScalar(uint c, float l, ref Guid g);
  int GetChannelVolumeLevel(uint c, out float l); int GetChannelVolumeLevelScalar(uint c, out float l);
  int SetMute([MarshalAs(UnmanagedType.Bool)] bool m, ref Guid g); int GetMute([MarshalAs(UnmanagedType.Bool)] out bool m);
}
[ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDevice {
  int Activate(ref Guid iid, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o);
  int OpenPropertyStore(int a, out IntPtr s); int GetId([MarshalAs(UnmanagedType.LPWStr)] out string id); int GetState(out int s);
}
[ComImport, Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceCollection { int GetCount(out uint n); int Item(uint i, out IMMDevice d); }
[ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IMMDeviceEnumerator {
  int EnumAudioEndpoints(int flow, int mask, out IMMDeviceCollection c);
  int GetDefaultAudioEndpoint(int flow, int role, out IMMDevice d);
  int GetDevice([MarshalAs(UnmanagedType.LPWStr)] string id, out IMMDevice d);
}
[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumerator {}
public static class Mic {
  static IMMDeviceEnumerator Devices() { return (IMMDeviceEnumerator)new MMDeviceEnumerator(); }
  static IAudioEndpointVolume Volume(IMMDevice d) {
    Guid iid = new Guid("5CDF2C82-841E-4546-9722-0CF74078229A"); object o;
    Marshal.ThrowExceptionForHR(d.Activate(ref iid, 23, IntPtr.Zero, out o)); // 23 = CLSCTX_ALL
    return (IAudioEndpointVolume)o;
  }
  // Coupe tous les micros actifs ; une ligne par micro : "1|id" s'il était déjà coupé, "0|id" sinon
  public static string MuteAll() {
    StringBuilder sb = new StringBuilder(); IMMDeviceCollection list; uint n;
    Marshal.ThrowExceptionForHR(Devices().EnumAudioEndpoints(1, 1, out list)); // 1 = eCapture, 1 = DEVICE_STATE_ACTIVE
    list.GetCount(out n);
    for (uint i = 0; i < n; i++) {
      try {
        IMMDevice d; string id; bool was; Guid none = Guid.Empty;
        Marshal.ThrowExceptionForHR(list.Item(i, out d)); d.GetId(out id);
        IAudioEndpointVolume v = Volume(d); v.GetMute(out was);
        Marshal.ThrowExceptionForHR(v.SetMute(true, ref none));
        sb.Append(was ? "1|" : "0|").Append(id).Append("\\n");
      } catch { }
    }
    return sb.ToString();
  }
  public static void SetMute(string id, bool mute) {
    try { IMMDevice d; Guid none = Guid.Empty; Marshal.ThrowExceptionForHR(Devices().GetDevice(id, out d)); Volume(d).SetMute(mute, ref none); } catch { }
  }
}
'@
`;

module.exports = timedEffect({
  key: 'micMute',
  ms: DURATION_MS,
  // orig = [{ id, was }] : chaque micro et son état « Muet » d'origine
  async apply(orig) {
    const out = await ps(TYPES, 'Write-Output ([Mic]::MuteAll())');
    if (orig !== undefined) return orig;
    const mics = (out || '').split(/\r?\n/).map((l) => /^([01])\|(.+)$/.exec(l.trim())).filter(Boolean)
      .map((m) => ({ id: m[2], was: m[1] === '1' }));
    return mics.length ? mics : null;
  },
  undo: (orig) => ps(TYPES, (orig || []).map((m) => `[Mic]::SetMute(${psString(m.id)}, $${m.was})`).join('\n')),
});

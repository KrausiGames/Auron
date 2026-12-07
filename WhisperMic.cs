using System;
using System.IO;
using System.Threading.Tasks;
using System.Threading;
using NAudio.Wave;
using Whisper.net;
using Whisper.net.Ggml;

sealed class WhisperMic : IDisposable {
 readonly object gate=new();
 readonly Action<string> result, status;
 readonly Func<bool> muted;
 readonly Func<int> pause;
 readonly MemoryStream audio=new();
 WaveInEvent capture;
 WhisperFactory factory;
 bool active, processing, speaking, disposed;
 DateTime lastVoice;
 int voiced;
 public static string ModelPath=>Path.Combine(AppContext.BaseDirectory,"Models","ggml-small.bin");
 public WhisperMic(Action<string> result,Action<string> status,Func<bool> muted,Func<int> pause){this.result=result;this.status=status;this.muted=muted;this.pause=pause;}
 public async Task Start(){
 if(disposed)throw new ObjectDisposedException(nameof(WhisperMic));
 if(!File.Exists(ModelPath)){
 status("Whisper-Modell wird geladen (ca. 466 MB) ...");
 Directory.CreateDirectory(Path.GetDirectoryName(ModelPath));
 var temp=ModelPath+".tmp";
 try{using(var model=await WhisperGgmlDownloader.Default.GetGgmlModelAsync(GgmlType.Small))using(var dest=File.Create(temp)){await model.CopyToAsync(dest);}File.Move(temp,ModelPath,true);}
 catch{if(File.Exists(temp))File.Delete(temp);throw;}
 }
 status("Whisper-Modell wird vorbereitet ...");
 var loaded=await Task.Run(()=>WhisperFactory.FromPath(ModelPath));
 lock(gate){if(disposed){loaded.Dispose();return;}factory=loaded;capture=new WaveInEvent{WaveFormat=new WaveFormat(16000,16,1),BufferMilliseconds=100};capture.DataAvailable+=Data;capture.RecordingStopped+=(s,e)=>{if(e.Exception!=null)status("Mikrofonfehler: "+e.Exception.Message);};active=true;capture.StartRecording();}
 status("KI-Mikrofon bereit (Deutsch)");
 }
 void Reset(){audio.SetLength(0);speaking=false;voiced=0;}
 void Data(object sender,WaveInEventArgs e){
 byte[] batch=null;
 lock(gate){
 if(!active||disposed)return;
 if(processing||muted()){Reset();return;}
 double sum=0;for(int i=0;i+1<e.BytesRecorded;i+=2){double v=BitConverter.ToInt16(e.Buffer,i)/32768.0;sum+=v*v;}
 bool loud=Math.Sqrt(sum/Math.Max(1,e.BytesRecorded/2))>=0.012;
 if(loud){if(!speaking){speaking=true;status("Sprache wird aufgenommen ...");}lastVoice=DateTime.UtcNow;voiced+=e.BytesRecorded;}
 if(speaking){audio.Write(e.Buffer,0,e.BytesRecorded);if((DateTime.UtcNow-lastVoice).TotalSeconds>=pause()||audio.Length>=16000*2*45){if(voiced>=9600){batch=audio.ToArray();int silenceBytes=(int)Math.Min(batch.Length,Math.Max(0,((DateTime.UtcNow-lastVoice).TotalSeconds-.3)*32000));silenceBytes-=silenceBytes%2;if(silenceBytes>0)Array.Resize(ref batch,batch.Length-silenceBytes);processing=true;}Reset();}}
 }
 if(batch!=null)_=Task.Run(()=>Transcribe(batch));
 }
 async Task Transcribe(byte[] batch){try{
 status("Whisper erkennt Sprache ...");
 using var wav=new MemoryStream();using(var writer=new WaveFileWriter(new IgnoreDisposeStream(wav),new WaveFormat(16000,16,1))){writer.Write(batch,0,batch.Length);}
 wav.Position=0;
 WhisperFactory loaded;lock(gate){if(disposed)return;loaded=factory;}
 using var processor=loaded.CreateBuilder().WithLanguage("de").Build();
 var text=new System.Text.StringBuilder();
 await foreach(var segment in processor.ProcessAsync(wav))text.Append(segment.Text);
 var value=text.ToString().Trim();if(active&&!disposed&&value.Length>0)result(value);
 }catch(Exception e){if(!disposed)status("Whisper-Fehler: "+e.Message);}
 finally{lock(gate){processing=false;if(disposed){factory?.Dispose();factory=null;}}}
 }
 public void Dispose(){WaveInEvent old;lock(gate){disposed=true;active=false;old=capture;capture=null;}if(old!=null){try{old.StopRecording();}catch{}old.Dispose();}lock(gate){audio.Dispose();if(!processing){factory?.Dispose();factory=null;}}}
 sealed class IgnoreDisposeStream : Stream{
 readonly Stream inner;public IgnoreDisposeStream(Stream s){inner=s;}
 public override bool CanRead=>inner.CanRead;public override bool CanSeek=>inner.CanSeek;public override bool CanWrite=>inner.CanWrite;
 public override long Length=>inner.Length;public override long Position{get=>inner.Position;set=>inner.Position=value;}
 public override void Flush()=>inner.Flush();public override int Read(byte[] b,int o,int c)=>inner.Read(b,o,c);public override long Seek(long o,SeekOrigin s)=>inner.Seek(o,s);public override void SetLength(long v)=>inner.SetLength(v);public override void Write(byte[] b,int o,int c)=>inner.Write(b,o,c);
 }
}
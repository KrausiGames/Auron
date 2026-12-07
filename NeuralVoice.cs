using System;
using System.IO;
using System.IO.Compression;
using System.Net.Http;
using System.Diagnostics;
using System.Globalization;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using System.Threading.Channels;
using System.Security.Cryptography;
using NAudio.Wave;

sealed class NeuralVoice : IDisposable {
 static readonly string Root=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"AuronVoice","Piper");
 const string Model="de_DE-thorsten-medium.onnx";
 const string Release="https://github.com/rhasspy/piper/releases/download/2023.11.14-2/piper_windows_amd64.zip";
 const string Base="https://huggingface.co/rhasspy/piper-voices/resolve/main/de/de_DE/thorsten/medium/";
 static string Exe=>Path.Combine(Root,"engine","piper.exe");
 static string ModelPath=>Path.Combine(Root,Model);
 public static bool Installed=>File.Exists(Exe)&&File.Exists(ModelPath)&&File.Exists(ModelPath+".json");
 public static async Task InstallAsync(){
  if(Installed)return;
  var staging=Root+"-"+Guid.NewGuid().ToString("N");
  Directory.CreateDirectory(staging);
  try{
   using var http=new HttpClient{Timeout=TimeSpan.FromMinutes(10)};
   async Task Download(string url,string file){using var response=await http.GetAsync(url,HttpCompletionOption.ResponseHeadersRead);response.EnsureSuccessStatusCode();using var output=File.Create(file);await response.Content.CopyToAsync(output);}
   var zip=Path.Combine(staging,"piper.zip");await Download(Release,zip);
   using(var stream=File.OpenRead(zip)){var hash=Convert.ToHexString(await SHA256.HashDataAsync(stream));if(!hash.Equals("f3c58906402b24f3a96d92145f58acba6d86c9b5db896d207f78dc80811efcea",StringComparison.OrdinalIgnoreCase))throw new IOException("Piper-Prüfsumme stimmt nicht.");}
   var unpack=Path.Combine(staging,"unpack");ZipFile.ExtractToDirectory(zip,unpack);
   var exes=Directory.GetFiles(unpack,"piper.exe",SearchOption.AllDirectories);if(exes.Length!=1)throw new IOException("Piper-Programm fehlt.");
   Directory.Move(Path.GetDirectoryName(exes[0])!,Path.Combine(staging,"engine"));
   await Download(Base+Model,Path.Combine(staging,Model));
   await Download(Base+Model+".json",Path.Combine(staging,Model+".json"));
   await Download(Base+"MODEL_CARD",Path.Combine(staging,"MODEL_CARD"));
   if(new FileInfo(Path.Combine(staging,Model)).Length<60000000)throw new IOException("Stimmenmodell unvollständig.");
   File.Delete(zip);if(Directory.Exists(unpack))Directory.Delete(unpack,true);
   if(Directory.Exists(Root))Directory.Delete(Root,true);
   Directory.Move(staging,Root);
  }finally{if(Directory.Exists(staging))Directory.Delete(staging,true);}
 }
 record Job(string Text,int Rate);
 record Audio(string Path,string Text);
 sealed class Session{
  public readonly CancellationTokenSource Cancel=new();
  public readonly Channel<Job> Text=Channel.CreateUnbounded<Job>();
  public readonly Channel<Audio> Audio=Channel.CreateBounded<Audio>(2);
  public int Count;
 }
 readonly Action<string> error;
 Session session;
 public volatile int Volume=80;
 public bool Busy=>Volatile.Read(ref session.Count)>0;
 public NeuralVoice(Action<string> onError){error=onError;session=Start();}
 Session Start(){
  var s=new Session();_=Task.Run(()=>Produce(s));_=Task.Run(()=>Play(s));return s;
 }
 public void Enqueue(string text,int rate){
  if(string.IsNullOrWhiteSpace(text))return;
  var s=session;Interlocked.Increment(ref s.Count);
  if(!s.Text.Writer.TryWrite(new Job(text,rate)))Interlocked.Decrement(ref s.Count);
 }
 static async Task<string> PrepareConfig(CancellationToken ct){
  var path=Path.Combine(Root,"voice-ascii-v3.json");
  if(File.Exists(path))return path;
  using var http=new HttpClient{Timeout=TimeSpan.FromSeconds(30)};
  var bytes=await http.GetByteArrayAsync(Base+Model+".json",ct);
  using var doc=JsonDocument.Parse(bytes);
  using var buffer=new MemoryStream();
  using(var writer=new Utf8JsonWriter(buffer)){
   writer.WriteStartObject();
   foreach(var prop in doc.RootElement.EnumerateObject()){
    writer.WritePropertyName(prop.Name);
    if(prop.Name=="phoneme_id_map"){
     writer.WriteStartObject();
     foreach(var entry in prop.Value.EnumerateObject()){
      int count=0;foreach(var rune in entry.Name.EnumerateRunes())count++;
      if(count!=1)continue; // Legacy Piper accepts only single-codepoint keys.
      writer.WritePropertyName(entry.Name);entry.Value.WriteTo(writer);
     }
     writer.WriteEndObject();
    }else prop.Value.WriteTo(writer);
   }
   writer.WriteEndObject();
  }
  var temp=path+"-"+Guid.NewGuid().ToString("N");
  try{await File.WriteAllBytesAsync(temp,buffer.ToArray(),ct);File.Move(temp,path,true);}
  finally{if(File.Exists(temp))File.Delete(temp);}
  return path;
 }
 async Task Produce(Session s){
  var ct=s.Cancel.Token;
  try{await foreach(var job in s.Text.Reader.ReadAllAsync(ct)){
   string wav=Path.Combine(Path.GetTempPath(),"auron-"+Guid.NewGuid().ToString("N")+".wav");
   try{
    var psi=new ProcessStartInfo(Exe){WorkingDirectory=Path.GetDirectoryName(Exe)!,UseShellExecute=false,CreateNoWindow=true,RedirectStandardInput=true,RedirectStandardError=true,StandardInputEncoding=new UTF8Encoding(false),StandardErrorEncoding=new UTF8Encoding(false)};
    foreach(var arg in new[]{"--model",ModelPath,"--config",await PrepareConfig(ct),"--output_file",wav,"--length_scale",Math.Clamp(1.18*Math.Pow(1.07,-job.Rate),0.95,2.0).ToString("F3",CultureInfo.InvariantCulture),"--sentence_silence","0.38","--noise_scale","0.45","--noise_w","0.45"})psi.ArgumentList.Add(arg);
    using var p=Process.Start(psi)??throw new IOException("Piper startet nicht.");
    using var registration=ct.Register(()=>{try{if(!p.HasExited)p.Kill(true);}catch{}});
    var stderr=p.StandardError.ReadToEndAsync();
    await p.StandardInput.WriteLineAsync(System.Text.RegularExpressions.Regex.Replace(job.Text.Normalize(NormalizationForm.FormC).Replace("**","").Replace("`","").Replace("\r"," ").Replace("\n"," "), @"\s+", " ").Trim());p.StandardInput.Close();
    await p.WaitForExitAsync(ct);var diagnostic=await stderr;
    if(p.ExitCode!=0||!File.Exists(wav)||new FileInfo(wav).Length<=44)throw new IOException("Piper: "+diagnostic);
    await s.Audio.Writer.WriteAsync(new Audio(wav,job.Text),ct);wav="";
   }catch(OperationCanceledException){break;}catch(Exception ex){error(ex.Message);try{await s.Audio.Writer.WriteAsync(new Audio("",job.Text),ct);}catch(OperationCanceledException){break;}}
   finally{if(wav!="")try{File.Delete(wav);}catch{}}
  }}catch(OperationCanceledException){}finally{s.Audio.Writer.TryComplete();}
 }
 async Task Play(Session s){
  var ct=s.Cancel.Token;
  try{await foreach(var audio in s.Audio.Reader.ReadAllAsync(ct)){
   try{
    if(audio.Path==""){
     using var fallback=new System.Speech.Synthesis.SpeechSynthesizer();fallback.Volume=Volume;foreach(var voice in fallback.GetInstalledVoices()){if(voice.Enabled&&voice.VoiceInfo.Culture.TwoLetterISOLanguageName=="de"){fallback.SelectVoice(voice.VoiceInfo.Name);break;}}
     using var registration=ct.Register(()=>{try{fallback.SpeakAsyncCancelAll();}catch{}});
     fallback.SpeakAsync(audio.Text);while(fallback.State==System.Speech.Synthesis.SynthesizerState.Speaking)await Task.Delay(50,ct);
    }else{
     using var reader=new AudioFileReader(audio.Path);using var output=new WaveOutEvent{DesiredLatency=100};output.Init(reader);output.Volume=Volume/100f;output.Play();
     while(output.PlaybackState==PlaybackState.Playing){output.Volume=Volume/100f;await Task.Delay(40,ct);} await Task.Delay(220,ct);
    }
   }catch(OperationCanceledException){break;}catch(Exception ex){error(ex.Message);}
   finally{if(audio.Path!="")try{File.Delete(audio.Path);}catch{}Interlocked.Decrement(ref s.Count);}
  }}catch(OperationCanceledException){}finally{while(s.Audio.Reader.TryRead(out var a))if(a.Path!="")try{File.Delete(a.Path);}catch{}}
 }
 public void Stop(){var old=session;old.Cancel.Cancel();old.Text.Writer.TryComplete();session=Start();}
 public void Dispose(){session.Cancel.Cancel();session.Text.Writer.TryComplete();}
}

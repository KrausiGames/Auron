using System;
using System.Drawing;
using System.Windows.Forms;
using System.IO;
using System.Speech.Synthesis;
using System.Net;
using System.Text;
using System.Text.Json;
using System.Threading.Tasks;
using System.Diagnostics;
using System.Security.Cryptography;
class Auron : Form {
 readonly string key=Convert.ToHexString(RandomNumberGenerator.GetBytes(24));
 readonly HttpListener server=new();
 readonly SpeechSynthesizer voice=new();
 readonly NeuralVoice neural; readonly CheckBox useNeural=new(); int speechRate=-1; bool suppressSpeech; string spokenPrefix="";
 WhisperMic mic;
 volatile bool micMuted; volatile int pauseSeconds=2; readonly Label micStatus=new();
 readonly TextBox input=new(), history=new();
 readonly Label status=new();
 readonly CheckBox listen=new(), read=new();
 readonly NumericUpDown pause=new();
 readonly System.Windows.Forms.Timer timer=new();
 readonly object gate=new();
 string pending="", pendingId="", tab="", delivery="", browserStage="";
 bool claimed, awaiting; int spokenLength=0; string lastReplyId="";
 DateTime seen=DateTime.MinValue, heard=DateTime.MinValue;
 public Auron(){
 neural=new NeuralVoice(t=>Ui(()=>Log("Auron-Stimme: "+t)));
 Text="Auron Voice 0.3.5"; Size=new Size(1100,760); MinimumSize=new Size(850,600); StartPosition=FormStartPosition.CenterScreen;
 BackColor=Color.FromArgb(17,24,39); ForeColor=Color.White; Font=new Font("Segoe UI",11);
 var grid=new TableLayoutPanel{Dock=DockStyle.Fill,Padding=new Padding(24),ColumnCount=1,RowCount=6};
 Controls.Add(grid); foreach(int h in new[]{65,70,145,100,50})grid.RowStyles.Add(new RowStyle(SizeType.Absolute,h));grid.RowStyles.Add(new RowStyle(SizeType.Percent,100));
 var head=Bar();head.Controls.Add(new Label{Text="AURON / VOICE",Font=new Font("Segoe UI",26,FontStyle.Bold),ForeColor=Color.Turquoise,AutoSize=true});grid.Controls.Add(head);
 var conn=Bar();conn.Controls.Add(B("ChatGPT öffnen",()=>Process.Start(new ProcessStartInfo("https://chatgpt.com"){UseShellExecute=true})));conn.Controls.Add(B("Code kopieren",()=>Clipboard.SetText(key)));status.AutoSize=true;status.MaximumSize=new Size(650,0);conn.Controls.Add(status);grid.Controls.Add(conn);
 var opts=Bar();listen.Text="KI-Mikrofon + Auto-Senden";listen.AutoSize=true;listen.CheckedChanged+=(s,e)=>Mic();opts.Controls.Add(listen);pause.Minimum=1;pause.Maximum=30;pause.Value=2;pause.Width=55;opts.Controls.Add(new Label{Text="Sprechpause (s)",AutoSize=true});opts.Controls.Add(pause);read.Text="Vorlesen";read.Checked=true;read.AutoSize=true;opts.Controls.Add(read);read.CheckedChanged+=(s,e)=>{if(!read.Checked)StopSpeech();};
 useNeural.Text="Auron-Stimme (Piper)";useNeural.AutoSize=true;useNeural.Checked=NeuralVoice.Installed;useNeural.Enabled=NeuralVoice.Installed;useNeural.CheckedChanged+=(s,e)=>StopSpeech();opts.Controls.Add(useNeural);
 var installing=false;var install=B("Auron-Stimme laden",async()=>{if(installing)return;if(NeuralVoice.Installed){useNeural.Checked=true;return;}if(MessageBox.Show("Einmalig Piper und das deutsche Thorsten-Modell herunterladen (ca. 100 MB)? Danach erfolgt die Sprachausgabe lokal.","Auron-Stimme",MessageBoxButtons.YesNo)!=DialogResult.Yes)return;try{installing=true;useNeural.Enabled=false;Log("Auron-Stimme wird geladen …");await NeuralVoice.InstallAsync();useNeural.Enabled=true;useNeural.Checked=true;Log("Auron-Stimme installiert.");}catch(Exception ex){Log("Installation: "+ex.Message);}finally{installing=false;}});opts.Controls.Add(install);
 var voices=new ComboBox{Width=190,DropDownStyle=ComboBoxStyle.DropDownList};foreach(var v in voice.GetInstalledVoices())if(v.Enabled)voices.Items.Add(v.VoiceInfo.Name);voices.SelectedIndexChanged+=(s,e)=>voice.SelectVoice(voices.Text);if(voices.Items.Count>0){voices.SelectedIndex=0;foreach(var v in voice.GetInstalledVoices())if(v.Enabled&&v.VoiceInfo.Gender==VoiceGender.Male&&v.VoiceInfo.Culture.TwoLetterISOLanguageName=="de"){voices.SelectedItem=v.VoiceInfo.Name;break;}}opts.Controls.Add(voices);
 var vol=new TrackBar{Minimum=0,Maximum=100,Value=80,Width=110,TickStyle=TickStyle.None};voice.Volume=80;vol.ValueChanged+=(s,e)=>{voice.Volume=vol.Value;neural.Volume=vol.Value;};opts.Controls.Add(vol); var rate=new NumericUpDown{Minimum=-5,Maximum=5,Value=-1,Width=55};voice.Rate=-1;rate.ValueChanged+=(s,e)=>{speechRate=(int)rate.Value;voice.Rate=speechRate;};opts.Controls.Add(new Label{Text="Tempo",AutoSize=true});opts.Controls.Add(rate);micStatus.AutoSize=true;micStatus.Text="KI-Mikrofon aus";opts.Controls.Add(micStatus);grid.Controls.Add(opts);
 Style(input);grid.Controls.Add(input);var buttons=Bar();buttons.Controls.Add(B("Frage senden",Send));buttons.Controls.Add(B("Frage zurückholen",()=>{lock(gate){if(pending!=""){if(claimed&&MessageBox.Show("Die Frage könnte bereits im Chat stehen. Bitte zuerst dort prüfen. Frage trotzdem zurückholen?","Übertragung zurücksetzen",MessageBoxButtons.YesNo)!=DialogResult.Yes)return;input.Text=pending;pending="";pendingId="";claimed=false;awaiting=false;browserStage="";delivery="Frage zurückgeholt";suppressSpeech=true;StopSpeech();micMuted=false;if(listen.Checked)micStatus.Text="KI-Mikrofon bereit (Deutsch)";heard=DateTime.MinValue;}}}));buttons.Controls.Add(B("Warten abbrechen",()=>{lock(gate){if(pending=="")return;pending="";pendingId="";claimed=false;awaiting=false;browserStage="";delivery="Warten abgebrochen – keine Frage erneut gesendet";suppressSpeech=true;StopSpeech();heard=DateTime.MinValue;micMuted=SpeechBusy;if(listen.Checked&&!micMuted)micStatus.Text="KI-Mikrofon bereit (Deutsch)";}}));buttons.Controls.Add(B("Stimme testen",()=>{suppressSpeech=false;Speak("Hallo, hier ist Auron. Schön, dass wir miteinander sprechen können.");}));buttons.Controls.Add(B("Stopp",()=>{suppressSpeech=true;StopSpeech();}));grid.Controls.Add(buttons);Style(history);history.ReadOnly=true;grid.Controls.Add(history);
 voice.SpeakStarted+=(s,e)=>Ui(()=>{micMuted=true;micStatus.Text="Auron spricht – Mikrofon pausiert";});
 voice.SpeakCompleted+=(s,e)=>Ui(()=>{if(e.Error!=null)Log("Sprachausgabe: "+e.Error.Message);lock(gate)micMuted=pending!=""||SpeechBusy;if(listen.Checked&&!micMuted)micStatus.Text="KI-Mikrofon bereit (Deutsch)";});
 timer.Interval=250;timer.Tick+=(s,e)=>{pauseSeconds=(int)pause.Value;lock(gate)micMuted=SpeechBusy||pending!="";if(listen.Checked&&neural.Busy)micStatus.Text="Auron spricht – Mikrofon pausiert";else if(listen.Checked&&!micMuted&&micStatus.Text.StartsWith("Auron spricht"))micStatus.Text="KI-Mikrofon bereit (Deutsch)";bool connected;lock(gate)connected=(DateTime.UtcNow-seen).TotalSeconds<15;lock(gate)status.Text=connected?(browserStage==""?(delivery==""?"Chat verbunden":delivery):browserStage):"Warte auf Chat";if(connected&&listen.Checked&&heard!=DateTime.MinValue&&!micMuted)Send();};timer.Start();
 try{server.Prefixes.Add("http://127.0.0.1:47837/auron/");server.Start();_=Serve();}catch(Exception e){Log(e.Message);}
 FormClosed+=(s,e)=>{timer.Stop();server.Close();mic?.Dispose();neural.Dispose();voice.Dispose();};
 }
 FlowLayoutPanel Bar()=>new(){Dock=DockStyle.Fill,BackColor=Color.FromArgb(30,41,59),AutoScroll=true};
 Button B(string t,Action a){var b=new Button{Text=t,AutoSize=true,Height=38,FlatStyle=FlatStyle.Flat,BackColor=Color.FromArgb(51,65,85)};b.Click+=(s,e)=>a();return b;}
 void Style(TextBox t){t.Multiline=true;t.Dock=DockStyle.Fill;t.BackColor=Color.FromArgb(30,41,59);t.ForeColor=Color.White;t.ScrollBars=ScrollBars.Vertical;}
 void Log(string t)=>history.AppendText(t+Environment.NewLine+Environment.NewLine);
 bool SpeechBusy=>neural.Busy||voice.State==SynthesizerState.Speaking;
 void StopSpeech(){neural.Stop();voice.SpeakAsyncCancelAll();}
 void Speak(string t){if(suppressSpeech||string.IsNullOrWhiteSpace(t))return;micMuted=true;micStatus.Text="Auron spricht – Mikrofon pausiert";if(useNeural.Checked&&NeuralVoice.Installed)neural.Enqueue(t,speechRate);else voice.SpeakAsync(t);}
 void Send(){var t=input.Text.Trim();if(t.Length==0)return;lock(gate){if((DateTime.UtcNow-seen).TotalSeconds>=15||pending!="")return;spokenLength=0;spokenPrefix="";suppressSpeech=false;pending=t;pendingId=Guid.NewGuid().ToString();claimed=false;awaiting=false;browserStage="";delivery="Frage wartet auf Browser";micMuted=true;}if(listen.Checked)micStatus.Text="Mikrofon pausiert – warte auf Antwort";input.Clear();heard=DateTime.MinValue;Log("Du: "+t);}
 void Ui(Action a){if(!IsDisposed&&IsHandleCreated)try{BeginInvoke(a);}catch(InvalidOperationException){}}
 async void Mic(){
 if(!listen.Checked){mic?.Dispose();mic=null;micStatus.Text="KI-Mikrofon aus";return;}
 if(!File.Exists(WhisperMic.ModelPath)&&MessageBox.Show("Für lokale deutsche Spracherkennung wird einmalig das Whisper-Modell (ca. 466 MB) heruntergeladen. Die Audioverarbeitung erfolgt lokal. Jetzt laden?","Whisper-Modell",MessageBoxButtons.YesNo,MessageBoxIcon.Question)!=DialogResult.Yes){listen.Checked=false;return;}
 var instance=new WhisperMic(t=>Ui(()=>{if(!listen.Checked||micMuted)return;input.AppendText((input.TextLength>0?" ":"")+t);heard=DateTime.UtcNow;micStatus.Text="Sprache erkannt";}),s=>Ui(()=>{if(listen.Checked)micStatus.Text=s;}),()=>micMuted,()=>pauseSeconds);
 mic=instance;
 try{await instance.Start();}catch(Exception e){if(mic==instance){Log("KI-Mikrofon: "+e.Message);listen.Checked=false;}}
 }
 async Task Serve(){while(server.IsListening){HttpListenerContext c;try{c=await server.GetContextAsync();}catch{return;}try{var r=c.Request;string output="{}";if(r.HttpMethod!="POST"||r.Headers["Authorization"]!="Bearer "+key){c.Response.StatusCode=401;}else{string id=r.Headers["X-Auron-Tab"]??"";string path=r.Url.AbsolutePath;lock(gate){if(path.EndsWith("/check")&&Guid.TryParse(id,out _)){tab=id;browserStage="";seen=DateTime.UtcNow;}else if(id!=tab||tab==""){c.Response.StatusCode=409;}else{seen=DateTime.UtcNow;if(path.EndsWith("/take")&&r.Headers["X-Auron-Ready"]=="1"){output=JsonSerializer.Serialize(new{text=pending,id=pendingId,claimed,awaiting});}else if(path.EndsWith("/claim")){using var msg=JsonDocument.Parse(r.InputStream);bool granted=!claimed&&pending!=""&&msg.RootElement.GetProperty("id").GetString()==pendingId;if(granted)claimed=true;output=JsonSerializer.Serialize(new{granted});}else if(path.EndsWith("/confirm")){using var confirm=JsonDocument.Parse(r.InputStream);if(r.Headers["X-Auron-Sent"]=="1"&&claimed&&pendingId!=""&&confirm.RootElement.GetProperty("id").GetString()==pendingId){claimed=true;awaiting=true;browserStage="";delivery="Gesendet – warte auf Antwort";}else {c.Response.StatusCode=409;delivery="Senden nicht bestätigt – Frage bleibt erhalten";}}else if(path.EndsWith("/status")){using var msg=JsonDocument.Parse(r.InputStream);browserStage=msg.RootElement.GetProperty("stage").GetString()??"";}else if(path.EndsWith("/disconnect")){tab="";seen=DateTime.MinValue;}else if(path.EndsWith("/reply")){using var doc=JsonDocument.Parse(r.InputStream);if(!doc.RootElement.GetProperty("final").GetBoolean()&&claimed&&pendingId!=""&&doc.RootElement.GetProperty("id").GetString()==pendingId){var partial=doc.RootElement.GetProperty("text").GetString()??"";if(partial.Length>spokenLength&&partial.StartsWith(spokenPrefix,StringComparison.Ordinal)){var rest=partial.Substring(spokenLength);var matches=System.Text.RegularExpressions.Regex.Matches(rest,@"[.!?](?=\s)");if(matches.Count>0){var end=matches[matches.Count-1].Index+1;var chunk=rest.Substring(0,end);spokenLength+=end;spokenPrefix=partial.Substring(0,spokenLength);BeginInvoke(new Action(()=>{if(read.Checked){micMuted=true;try{Speak(chunk);}catch(Exception ex){Log("Sprachausgabe: "+ex.Message);}}}));}}}else if(doc.RootElement.GetProperty("final").GetBoolean()&&lastReplyId!=""&&doc.RootElement.GetProperty("id").GetString()==lastReplyId){/* already accepted */}else if(doc.RootElement.GetProperty("final").GetBoolean()&&claimed&&pendingId!=""&&doc.RootElement.GetProperty("id").GetString()==pendingId&&!string.IsNullOrWhiteSpace(doc.RootElement.GetProperty("text").GetString())){lastReplyId=pendingId;pending="";pendingId="";claimed=false;awaiting=false;var t=doc.RootElement.GetProperty("text").GetString()??"";var tail=t.StartsWith(spokenPrefix,StringComparison.Ordinal)?t.Substring(Math.Min(spokenLength,t.Length)):"";spokenLength=0;spokenPrefix="";browserStage="";delivery="Antwort empfangen";BeginInvoke(new Action(()=>{Log("Auron: "+t);if(read.Checked){micMuted=true;try{if(!string.IsNullOrWhiteSpace(tail))Speak(tail);}catch(Exception ex){Log("Sprachausgabe: "+ex.Message);micMuted=false;if(listen.Checked)micStatus.Text="KI-Mikrofon bereit (Deutsch)";}}else{micMuted=false;if(listen.Checked)micStatus.Text="KI-Mikrofon bereit (Deutsch)";}}));}else c.Response.StatusCode=409;}}}}var b=Encoding.UTF8.GetBytes(output);c.Response.ContentType="application/json";await c.Response.OutputStream.WriteAsync(b);}catch{c.Response.StatusCode=400;}finally{c.Response.Close();}}}
 [STAThread] static void Main(){Application.EnableVisualStyles();Application.SetCompatibleTextRenderingDefault(false);Application.Run(new Auron());}
}
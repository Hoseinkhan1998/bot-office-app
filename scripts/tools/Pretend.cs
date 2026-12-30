// Plays `claude`, `codex` or `agy` for the check of the accounts window. What it does stands in a text file of the check.
using System; using System.IO; using System.Diagnostics; using System.Text.RegularExpressions; using System.Threading;
static class Pretend {
  static string dir = Environment.GetEnvironmentVariable("PRETEND_FOLDER");
  static string name = Path.GetFileNameWithoutExtension(Process.GetCurrentProcess().MainModule.FileName).ToLower();
  static string Here(string end) { return Path.Combine(dir, name + end); }
  static void Say(string words) { Console.Out.Write(words + "\n"); Console.Out.Flush(); }
  // so much of `codex app-server` that a turn begins and ends. Its first command takes as many ms as stand in codex.first, once for each folder.
  static int Codex() {
    string line; var ready = new System.Collections.Generic.HashSet<string>(); Console.InputEncoding = Console.OutputEncoding = new System.Text.UTF8Encoding(false);
    while ((line = Console.In.ReadLine()) != null) {
      var id = Regex.Match(line, "\"id\":(\\d+)"); var method = Regex.Match(line, "\"method\":\"([^\"]+)\"").Groups[1].Value; if (!id.Success) continue;
      string answer = "{}";
      if (method == "account/read") answer = "{\"account\":{\"email\":\"boss@example.com\"}}";
      if (method == "skills/list") answer = "{\"data\":[]}";
      if (method == "model/list") answer = "{\"data\":[{\"id\":\"made-up\",\"displayName\":\"Made up\",\"isDefault\":true,\"supportedReasoningEfforts\":[]}]}";
      if (method == "mcpServerStatus/list") answer = "{\"data\":[{\"name\":\"office\",\"tools\":{\"x\":{}}}]}";
      if (method == "thread/start" || method == "thread/resume") answer = "{\"model\":\"made-up\",\"thread\":{\"id\":\"t1\"},\"sandbox\":{\"type\":\"workspaceWrite\"}}";
      if (method == "command/exec") {
        string done = Here(".done"); int ms = File.Exists(Here(".first")) && !File.Exists(done) ? int.Parse(File.ReadAllText(Here(".first")).Trim()) : 0;
        File.AppendAllText(Here(".log"), "first " + ms + "\n"); Thread.Sleep(ms); if (ms > 0) File.WriteAllText(done, "");
        answer = "{\"exitCode\":0,\"stdout\":\"\",\"stderr\":\"\"}";
      }
      Say("{\"jsonrpc\":\"2.0\",\"id\":" + id.Groups[1].Value + ",\"result\":" + answer + "}");
      if (method == "turn/start") {
        Say("{\"method\":\"turn/started\",\"params\":{\"threadId\":\"t1\",\"turn\":{\"id\":\"u1\"}}}"); Thread.Sleep(300);
        Say("{\"method\":\"item/completed\",\"params\":{\"threadId\":\"t1\",\"item\":{\"type\":\"agentMessage\",\"id\":\"i1\",\"text\":\"I am at work now.\"}}}");
        Say("{\"method\":\"turn/completed\",\"params\":{\"threadId\":\"t1\",\"turn\":{\"id\":\"u1\",\"status\":\"completed\"}}}");
      }
    }
    return 0;
  }
  static int Main(string[] a) {
    string all = string.Join(" ", a), mode = File.Exists(Here(".txt")) ? File.ReadAllText(Here(".txt")).Trim() : "ok";
    bool inside = File.Exists(Here(".in"));
    if (name == "winget") {
      Console.WriteLine("Found " + a[2] + "\nInstalling..."); Thread.Sleep(1500);
      string to = Path.Combine(Environment.GetEnvironmentVariable("USERPROFILE"), ".local\\bin"); Directory.CreateDirectory(to);
      File.Copy(Process.GetCurrentProcess().MainModule.FileName, Path.Combine(to, "claude.exe"), true); return 0;
    }
    if (mode == "blocked") { Console.Error.WriteLine("This program is blocked by group policy."); return 5; }
    if (mode == "slow" && all == "--version") Thread.Sleep(24000);
    if (all == "--version") { Console.WriteLine(name == "claude" ? "2.1.400 (Claude Code)" : name == "codex" ? "codex-cli 0.180.0" : File.Exists(Here(".ver")) ? File.ReadAllText(Here(".ver")).Trim() : "1.6.4"); return 0; }
    if (all == "update") {
      // what stands in its file is what goes wrong; without one it becomes the newest
      Thread.Sleep(2500); string wrong = File.Exists(Here(".update")) ? File.ReadAllText(Here(".update")).Trim() : "";
      if (wrong != "") { Console.Error.WriteLine(wrong); return 1; }
      File.WriteAllText(Here(".ver"), "1.6.4"); File.WriteAllText(Here(".txt"), "ok"); Console.WriteLine("Updated to 1.6.4"); return 0;
    }
    if (all == "--help" && name == "claude") { foreach (var one in "input-format output-format setting-sources mcp-config strict-mcp-config disable-slash-commands tools session-id resume no-chrome chrome effort".Split(' ')) Console.WriteLine("  --" + one + " <x>"); Console.WriteLine("  --permission-mode <mode>  (choices: \"manual\", \"plan\")\n\nCommands:\n  auth   Sign in"); return 0; }
    if (all == "--help") { Console.WriteLine("Usage of agy.exe:\n  login  Sign in\n  usage  Limits\n" + (mode == "old" ? "" : "  acp   Start the server")); return 0; }
    if (all.StartsWith("app-server generate-json-schema")) { File.WriteAllText(Path.Combine(a[a.Length - 1], "ServerNotification.json"), "mcpServer/startupStatus/updated"); return 0; }
    if (all == "auth status" || all == "login status" || all == "login --status") {
      if (mode == "network") {
        if (name == "agy") { Console.Error.WriteLine("Error: could not verify saved credentials: Post \"https://oauth2.example.com/token\": dial tcp: lookup oauth2.example.com: no such host"); return 1; }
      }
      if (name == "claude") Console.WriteLine("{\"loggedIn\": " + (inside ? "true, \"email\": \"boss@example.com\", \"subscriptionType\": \"pro\"" : "false") + "}");
      else Console.WriteLine(!inside ? "Not logged in" : name == "agy" ? "Signed in as boss@example.com (Google OAuth)." : "Logged in using ChatGPT");
      return inside ? 0 : 1;
    }
    if (all == "auth login" || all == "login") {
      File.AppendAllText(Here(".log"), "login " + Process.GetCurrentProcess().Id + " " + (Console.IsInputRedirected ? "hidden" : "window") + " " + Environment.GetEnvironmentVariable("HTTPS_PROXY") + "\n");
      Console.WriteLine("Opening browser to sign in\nIf it did not open, visit https://auth.example.com/?code=secret123");
      if (mode == "fail") { Thread.Sleep(1200); Console.Error.WriteLine("Error: login for boss@example.com failed: dial tcp: lookup auth.example.com: no such host"); return 1; }
      if (mode == "wait" || (mode == "code" && Console.IsInputRedirected)) { Console.WriteLine("Paste code here if prompted >"); Thread.Sleep(Timeout.Infinite); }
      Thread.Sleep(4000);
      File.WriteAllText(Here(".in"), "");
      return 0;
    }
    if (all.StartsWith("features list")) return 0;
    if (name == "codex" && all.StartsWith("app-server")) return Codex();
    if (all.StartsWith("mcp list")) { Console.WriteLine("[]"); return 0; }
    if (all == "usage") return 0;
    // the real one refuses at once what it does not know; waiting for words here would cost the office its full 20 seconds
    if (all.EndsWith(" nonsense")) { Console.Error.WriteLine("error: unknown option '" + a[a.Length - 2] + "'"); return 1; }
    string line;
    while ((line = Console.In.ReadLine()) != null) {
      var asked = Regex.Match(line, "\"request_id\":\"([^\"]+)\""); var id = Regex.Match(line, "\"id\":(\\d+)");
      // a service that takes the account and refuses the version
      if (line.StartsWith("{\"type\":\"user\"")) {
        Console.WriteLine("{\"type\":\"system\",\"subtype\":\"init\",\"model\":\"made-up\",\"tools\":[\"mcp__office__x\"],\"mcp_servers\":[{\"name\":\"office\",\"status\":\"connected\"}]}");
        Console.WriteLine("{\"type\":\"result\",\"subtype\":\"success\",\"is_error\":true,\"result\":\"Your version of Claude Code (2.1.41) needs an update. A newer version is required to continue.\"}");
        continue;
      }
      if (asked.Success) Console.WriteLine("{\"type\":\"control_response\",\"response\":{\"subtype\":\"success\",\"request_id\":\"" + asked.Groups[1].Value + "\",\"response\":{}}}");
      else if (id.Success) Console.WriteLine("{\"jsonrpc\":\"2.0\",\"id\":" + id.Groups[1].Value + ",\"result\":{}}");
    }
    return 0;
  }
}

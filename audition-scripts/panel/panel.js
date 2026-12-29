/*
 * Runs in the Audition MCP panel. Takes requests from a folder that the server writes to, one at a time, and
 * has Audition run bridge.jsx for each. bridge.jsx runs only the operations in its own list. The panel opens no
 * network port and needs no Node.js.
 */
(function () {
  var PROTOCOL = 1;
  var REQUEST = /^([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\.json$/;
  var fs = window.cep.fs;
  var host = window.__adobe_cep__;
  var busy = false;

  /** CEP gives folders as encoded file URLs on some systems, and as plain paths on others. */
  function folder(name) {
    var path = decodeURI(host.getSystemPath(name));
    return path.replace(/^file:\/\/\/([A-Za-z]:)/, "$1").replace(/^file:\/\//, "").replace(/\\/g, "/");
  }
  /** As JSON, but also valid as ExtendScript source, where U+2028 may not stand in a string. */
  function literal(value) {
    return JSON.stringify(value).replace(/[\u007f-\uffff]/g, function (c) {
      return "\\u" + ("0000" + c.charCodeAt(0).toString(16)).slice(-4);
    });
  }
  /** Written under another name first, so the server never reads half a file. */
  function write(path, value) {
    if (fs.writeFile(path + ".tmp", JSON.stringify(value)).err) return false;
    if (!fs.stat(path).err) fs.deleteFile(path);
    return !fs.rename(path + ".tmp", path).err;
  }

  // The home folder is two levels above the settings folder on Windows and macOS. The settings folder itself does
  // not work: Windows gives programs that a Store app starts, such as Claude Desktop, their own copy of it.
  var root = folder("userData").replace(/\/$/, "").split("/").slice(0, -2).join("/") + "/.audition-mcp/bridge";
  var script = folder("extension") + "/bridge.jsx";

  function run(id, request) {
    var response = root + "/responses/" + id + ".json";
    busy = true;
    var full = { op: request.op, args: request.args, expiresAt: request.expiresAt, response: response, started: root + "/responses/" + id + ".started" };
    host.evalScript("var AUDITION_MCP_REQUEST = " + literal(full) + "; $.evalFile(new File(" + literal(script) + "));", function (result) {
      busy = false;
      if (result === "EvalScript error." && fs.stat(response).err) {
        write(response, { ok: false, error: { code: "AUDITION_ERROR", message: "Audition could not run the script of the Audition MCP panel. Install the panel again." } });
      }
    });
  }

  function poll() {
    if (busy) return;
    var names = fs.readdir(root + "/requests").data || [];
    for (var i = 0; i < names.length; i++) {
      var match = REQUEST.exec(names[i]);
      if (!match) continue;
      var path = root + "/requests/" + names[i];
      var file = fs.readFile(path);
      // Deleting claims the request. If the server withdrew it first, it must not run.
      if (file.err || fs.deleteFile(path).err) continue;
      try {
        run(match[1], JSON.parse(file.data));
      } catch (error) {
        void error;
        write(root + "/responses/" + match[1] + ".json", { ok: false, error: { code: "VALIDATION_ERROR", message: "The panel could not read the request." } });
      }
      return;
    }
  }

  function heartbeat() {
    var ok = write(root + "/status.json", { protocol: PROTOCOL, time: Date.now() });
    document.getElementById("state").textContent = ok ? "Ready" : "Waiting for the server";
  }

  heartbeat();
  setInterval(heartbeat, 1000);
  setInterval(poll, 50);
})();

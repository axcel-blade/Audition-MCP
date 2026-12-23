/*
 * Runs one request inside Audition. The server writes a small script that sets AUDITION_MCP_REQUEST
 * and evaluates this file. Only the operations listed in OPS can run. ExtendScript is ECMAScript 3,
 * and it reads a nested "a ? b : c ? d : e" from the left, so never nest conditional expressions.
 */
(function (request) {
  function has(object, key) {
    return Object.prototype.hasOwnProperty.call(object, key);
  }

  // ---- JSON, which ExtendScript does not have ----
  function quote(text) {
    var out = '"';
    for (var i = 0; i < text.length; i++) {
      var code = text.charCodeAt(i);
      if (code === 34 || code === 92) out += "\\" + text.charAt(i);
      else if (code < 32 || code > 126) out += "\\u" + ("0000" + code.toString(16)).slice(-4);
      else out += text.charAt(i);
    }
    return out + '"';
  }
  function toJson(value) {
    if (value === null || value === undefined) return "null";
    if (typeof value === "string") return quote(value);
    if (typeof value === "number") return isFinite(value) ? String(value) : "null";
    if (typeof value === "boolean") return String(value);
    var parts = [];
    if (value instanceof Array) {
      for (var i = 0; i < value.length; i++) parts.push(toJson(value[i]));
      return "[" + parts.join(",") + "]";
    }
    for (var key in value) if (has(value, key)) parts.push(quote(key) + ":" + toJson(value[key]));
    return "{" + parts.join(",") + "}";
  }
  function write(path, text) {
    var file = new File(path);
    file.encoding = "UTF-8";
    if (!file.open("w")) throw new Error("Cannot write " + path);
    file.write(text);
    file.close();
  }

  // ---- Helpers ----
  function fail(code, message) {
    var error = new Error(message);
    error.code = code;
    throw error;
  }
  function kind(doc) {
    var name = doc.reflect.name;
    if (name === "WaveDocument") return "waveform";
    return name === "MultitrackDocument" ? "multitrack" : "other";
  }
  /** Audition opens a video as a CompoundDocument with a Document (picture) and a WaveDocument (sound). Only the sound is usable. */
  function videoPart(doc) {
    var name = doc.reflect.name;
    return name === "CompoundDocument" || name === "Document";
  }
  function sound(doc) {
    if (doc.reflect.name !== "CompoundDocument") return doc;
    for (var i = 0; i < doc.subDocuments.length; i++) {
      if (kind(doc.subDocuments[i]) === "waveform") return doc.subDocuments[i];
    }
    return fail("WRONG_DOCUMENT_TYPE", "The video is open in Audition, but it has no sound.");
  }
  function find(id, wanted) {
    var docs = app.documents;
    for (var i = 0; i < docs.length; i++) {
      if (docs[i].id !== id) continue;
      if (wanted && kind(docs[i]) !== wanted) fail("WRONG_DOCUMENT_TYPE", "This needs a " + wanted + " document. \"" + docs[i].displayName + "\" is not one.");
      return docs[i];
    }
    return fail("NOT_FOUND", "No open document has the id \"" + id + "\". Use list_documents.");
  }
  function idle(doc) {
    if (kind(doc) === "waveform" && doc.isBusy) fail("RETRY", "\"" + doc.displayName + "\" is busy.");
    return doc;
  }
  /** Commands act on the active document, and Audition switches only after the script has ended. */
  function active(id, wanted) {
    var doc = idle(find(id, wanted));
    if (!app.activeDocument || app.activeDocument.id !== id) {
      doc.activate();
      fail("RETRY", "Audition did not switch to \"" + doc.displayName + "\".");
    }
    return doc;
  }
  function command(name) {
    if (!app.isCommandEnabled(name) || !app.invokeCommand(name)) fail("COMMAND_UNAVAILABLE", "Audition does not allow the command " + name + " now.");
  }
  function samples(doc, seconds) {
    return Math.round(seconds * doc.sampleRate);
  }
  /** Audition reports a failed save or export as an object with flags. */
  function checkSaved(result) {
    if (result && result.subDocument === true) fail("WRONG_DOCUMENT_TYPE", "This is the sound of a video. Open the video with open_file, which copies its sound to a new document.");
    var problems = [];
    if (result && typeof result === "object") {
      var flags = ["error", "fileReadOnly", "folderReadOnly", "internal", "invalidFilename", "invalidSampleType", "invalidSettings", "missingPath", "openDocument"];
      for (var i = 0; i < flags.length; i++) if (result[flags[i]] === true) problems.push(flags[i]);
    }
    if (result === false || problems.length) fail("AUDITION_ERROR", "Audition did not write the file" + (problems.length ? ": " + problems.join(", ") : "") + ".");
  }
  function select(doc, start, end) {
    doc.playheadPosition = samples(doc, start);
    command("Edit.SetInPointToCTI");
    doc.playheadPosition = samples(doc, end);
    command("Edit.SetOutPointToCTI");
  }
  function trackOf(doc, trackId) {
    var tracks = doc.audioTracks;
    for (var i = 0; i < tracks.length; i++) if (tracks[i].id === trackId) return tracks[i];
    return fail("NOT_FOUND", "The session has no track with the id " + trackId + ". Use get_document.");
  }
  function clipOf(doc, clipId) {
    var tracks = doc.audioTracks.audioClipTracks;
    for (var i = 0; i < tracks.length; i++) {
      var clips = tracks[i].audioClips;
      for (var j = 0; j < clips.length; j++) if (clips[j].id === clipId) return { track: tracks[i], clip: clips[j] };
    }
    return fail("NOT_FOUND", "The session has no clip with the id \"" + clipId + "\". Use get_document.");
  }
  function selectClip(doc, clip) {
    doc.audioClipSelection.clear();
    doc.audioClipSelection.add(clip);
  }
  function fileFormat(format) {
    var names = { wav: "FORMAT_WAVE_PCM", mp3: "FORMAT_MP3_AUDIO", flac: "FORMAT_FLAC_FREE_LOSSLESS_AUDIO_CODEC", aif: "FORMAT_AIFF", ogg: "FORMAT_XIPH_OGG_CONTAINER", aac: "FORMAT_MPEG_2AAC" };
    if (!names[format]) fail("VALIDATION_ERROR", "Unknown format " + format);
    return new AudioFileFormat(AudioFileFormat[names[format]]);
  }
  function layout(channels) {
    var common = { 1: AudioChannelLayout.CHANNELLAYOUT_MONO, 2: AudioChannelLayout.CHANNELLAYOUT_STEREO, 6: AudioChannelLayout.CHANNELLAYOUT_51 };
    return AudioChannelLayout.createCommonAudioChannelLayout(common[channels]);
  }

  // ---- Descriptions ----
  function summary(doc) {
    var type = kind(doc);
    var out = { id: doc.id, name: doc.displayName, type: type, path: doc.path || null, unsavedChanges: doc.dirty };
    if (type === "other") return out;
    out.active = !!app.activeDocument && app.activeDocument.id === doc.id;
    out.sampleRate = doc.sampleRate;
    out.duration = doc.duration / doc.sampleRate;
    if (type === "waveform") {
      out.busy = doc.isBusy;
      if (doc.isBusy) out.progress = doc.busyProgress;
    }
    return out;
  }
  function describeClip(doc, clip) {
    return { id: clip.id, name: clip.name, start: clip.startTime / doc.sampleRate, duration: clip.duration / doc.sampleRate, sourceId: clip.link ? clip.link.id : null };
  }
  function describeTrack(doc, track) {
    var types = {};
    types[AudioTrack.AUDIOTRACKTYPE_CLIP] = "clip";
    types[AudioTrack.AUDIOTRACKTYPE_BUS] = "bus";
    types[AudioTrack.AUDIOTRACKTYPE_MIX] = "mix";
    var type = types[track.type] || "unknown";
    var out = { id: track.id, name: track.name, type: type };
    if (type === "mix") return out;
    out.mute = track.mute;
    out.solo = track.solo;
    if (type === "clip") {
      out.clips = [];
      for (var i = 0; i < track.audioClips.length; i++) out.clips.push(describeClip(doc, track.audioClips[i]));
    }
    return out;
  }
  function describe(doc) {
    var out = summary(doc);
    if (out.type === "other") return out;
    out.playhead = doc.playheadPosition / doc.sampleRate;
    out.markers = [];
    for (var i = 0; i < doc.markers.length; i++) {
      var m = doc.markers[i];
      out.markers.push({ name: m.name, start: m.start / doc.sampleRate, duration: m.length / doc.sampleRate, type: m.type, description: m.description });
    }
    if (out.type === "waveform") {
      out.format = { file: doc.fileFormat ? doc.fileFormat.title : null, bitDepth: doc.audioFormat.bitDepth, channels: doc.audioFormat.channelLayout.length };
    } else {
      out.tracks = [];
      for (var t = 0; t < doc.audioTracks.length; t++) out.tracks.push(describeTrack(doc, doc.audioTracks[t]));
    }
    return out;
  }
  function list() {
    var out = [];
    for (var i = 0; i < app.documents.length; i++) {
      if (!videoPart(app.documents[i])) out.push(summary(app.documents[i]));
    }
    return out;
  }

  // ---- Operations ----
  var WAVE_COMMANDS = { "delete": "Edit.Delete", crop: "Edit.Crop", silence: "Effects.Silence", reverse: "Effects.Reverse", invert: "Effects.Invert", copy_to_new: "Edit.CopyToNew" };
  var OPS = {
    status: function () {
      return { version: app.version, build: app.buildNumber, documents: list().length };
    },
    list: list,
    describe: function (a) {
      return describe(find(a.id));
    },
    open: function (a) {
      return summary(sound(app.openDocument(new DocumentOpenParameter(a.path))));
    },
    activate: function (a) {
      return summary(active(a.id));
    },
    save: function (a) {
      var doc = idle(find(a.id));
      var multitrack = kind(doc) === "multitrack";
      if (!doc.path && !a.path) fail("NO_PATH", "This document has never been saved. Pass a path.");
      if (!a.path && /\.(mp4|mov|avi|mxf)$/i.test(doc.path)) fail("NO_PATH", "This is the sound of a video, which cannot be saved into the video. Open the video with open_file, which copies its sound to a new document.");
      if (!a.path) checkSaved(multitrack ? doc.saveDocument(new MultitrackSaveParameter()) : doc.saveDocument());
      else if (multitrack) checkSaved(doc.saveAsDocument(a.path, new MultitrackSaveAsParameter()));
      else {
        var params = new WaveDocumentSaveAsParameters();
        params.fileFormat = fileFormat(a.format);
        params.includeMetadata = true;
        checkSaved(doc.saveAsDocument(a.path, params));
      }
      return {};
    },
    export_wave: function (a) {
      var doc = idle(find(a.id, "waveform"));
      var params = new WaveDocumentExportParameters();
      params.fileFormat = fileFormat(a.format);
      params.includeMetadata = a.metadata;
      if (a.sampleRate || a.bitDepth || a.channels) {
        var type = new SampleTypeConvertParameters();
        type.sampleRate = a.sampleRate || doc.sampleRate;
        type.bitDepth = a.bitDepth || doc.audioFormat.bitDepth;
        type.channelLayout = a.channels ? layout(a.channels) : doc.audioFormat.channelLayout;
        params.sampleTypeConversion = type;
      }
      checkSaved(doc.exportDocument(a.path, params));
      return {};
    },
    close: function (a) {
      var doc = idle(find(a.id));
      // An unsaved document would open a dialog and block Audition.
      if (doc.dirty) doc.dirty = false;
      if (!doc.closeDocument()) fail("AUDITION_ERROR", "Audition could not close the document now.");
      return {};
    },
    edit_wave: function (a) {
      var doc = active(a.id, "waveform");
      var name = WAVE_COMMANDS[a.command];
      if (!name) fail("VALIDATION_ERROR", "Unknown edit " + a.command);
      var length = doc.duration / doc.sampleRate;
      var end = a.end === null ? length : a.end;
      if (a.start >= end || end > length + 0.001) fail("VALIDATION_ERROR", "The range must lie inside the audio, which is " + length + " s long.");
      select(doc, a.start, Math.min(end, length));
      command(name);
      return {};
    },
    favorite: function (a) {
      var doc = active(a.id, "waveform");
      if (a.start === null && a.end === null) command("Edit.SelectAll");
      else select(doc, a.start || 0, a.end === null ? doc.duration / doc.sampleRate : a.end);
      if (!doc.applyFavorite(a.name)) fail("NOT_FOUND", "Audition could not apply the favorite \"" + a.name + "\". Use list_favorites.");
      return {};
    },
    history: function (a) {
      active(a.id);
      command(a.redo ? "Edit.Redo" : "Edit.Undo");
      return {};
    },
    add_marker: function (a) {
      var doc = idle(find(a.id));
      if (!doc.addMarker(samples(doc, a.start), samples(doc, a.duration), a.name, "Cue", a.description)) fail("AUDITION_ERROR", "Audition did not add the marker.");
      return {};
    },
    delete_markers: function (a) {
      active(a.id);
      command("Edit.DeleteAllMarkers");
      return {};
    },
    transport: function (a) {
      var doc = active(a.id);
      if (a.position !== null) doc.playheadPosition = samples(doc, a.position);
      if (a.action === "play") app.transport.play();
      if (a.action === "stop") app.transport.stop();
      return {};
    },
    transport_state: function () {
      return { playing: app.transport.isPlaying };
    },
    mixdown: function (a) {
      active(a.id, "multitrack");
      var before = list();
      command("Multitrack.MixdownAllToNewFile");
      return before;
    },
    add_track: function (a) {
      var doc = find(a.id, "multitrack");
      var track = doc.audioTracks.add(layout(a.channels), a.type === "bus" ? AudioTrack.AUDIOTRACKTYPE_BUS : AudioTrack.AUDIOTRACKTYPE_CLIP);
      track.name = a.name;
      return describeTrack(doc, track);
    },
    update_track: function (a) {
      var doc = find(a.id, "multitrack");
      var track = trackOf(doc, a.trackId);
      if (a.name !== null) track.name = a.name;
      if (a.mute !== null) track.mute = a.mute;
      if (a.solo !== null) track.solo = a.solo;
      return describeTrack(doc, track);
    },
    remove_track: function (a) {
      var doc = find(a.id, "multitrack");
      if (!doc.audioTracks.remove(trackOf(doc, a.trackId))) fail("AUDITION_ERROR", "Audition did not remove the track.");
      return {};
    },
    add_clip: function (a) {
      var doc = find(a.id, "multitrack");
      var source = idle(find(a.sourceId, "waveform"));
      if (source.sampleRate !== doc.sampleRate) fail("SAMPLE_RATE_MISMATCH", "The audio has " + source.sampleRate + " Hz and the session " + doc.sampleRate + " Hz. Convert it first with export_audio and its sampleRate option, then open the new file.");
      var track = trackOf(doc, a.trackId);
      if (track.type !== AudioTrack.AUDIOTRACKTYPE_CLIP) fail("VALIDATION_ERROR", "Clips go on clip tracks only.");
      var clip = track.audioClips.add(source);
      if (!clip) fail("AUDITION_ERROR", "Audition did not add the clip.");
      clip.startTime = samples(doc, a.start);
      return describeClip(doc, clip);
    },
    move_clip: function (a) {
      var doc = find(a.id, "multitrack");
      var clip = clipOf(doc, a.clipId).clip;
      clip.startTime = samples(doc, a.start);
      return describeClip(doc, clip);
    },
    split_clip: function (a) {
      var doc = active(a.id, "multitrack");
      var found = clipOf(doc, a.clipId);
      var at = samples(doc, a.at);
      if (at <= found.clip.startTime || at >= found.clip.startTime + found.clip.duration) fail("VALIDATION_ERROR", "The split must lie inside the clip.");
      selectClip(doc, found.clip);
      doc.playheadPosition = at;
      command("Clip.Split");
      return describeTrack(doc, found.track);
    },
    trim_clip: function (a) {
      var doc = active(a.id, "multitrack");
      var clip = clipOf(doc, a.clipId).clip;
      var from = clip.startTime;
      var to = clip.startTime + clip.duration;
      var start = a.start === null ? from : samples(doc, a.start);
      var end = a.end === null ? to : samples(doc, a.end);
      if (start < from || end > to || start >= end) fail("VALIDATION_ERROR", "A trim can only shorten the clip, which runs from " + from / doc.sampleRate + " s to " + to / doc.sampleRate + " s.");
      selectClip(doc, clip);
      if (start > from) {
        doc.playheadPosition = start;
        command("Clip.TrimHeadToCTI");
      }
      if (end < to) {
        doc.playheadPosition = end;
        command("Clip.TrimTailToCTI");
      }
      return describeClip(doc, clip);
    },
    remove_clip: function (a) {
      var found = clipOf(find(a.id, "multitrack"), a.clipId);
      if (!found.track.audioClips.remove(found.clip)) fail("AUDITION_ERROR", "Audition did not remove the clip.");
      return {};
    }
  };

  // ---- Run ----
  if (new Date().getTime() > request.expiresAt) return;
  write(request.started, "1");
  var answer;
  try {
    if (!has(OPS, request.op)) fail("VALIDATION_ERROR", "Unknown operation " + request.op);
    answer = { ok: true, result: OPS[request.op](request.args) };
  } catch (e) {
    answer = { ok: false, error: { code: e.code || "AUDITION_ERROR", message: String(e.message || e) } };
  }
  write(request.response + ".tmp", toJson(answer));
  new File(request.response + ".tmp").rename(new File(request.response).name);
})(AUDITION_MCP_REQUEST);

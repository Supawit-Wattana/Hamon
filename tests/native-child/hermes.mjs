import {existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync} from 'node:fs';
import {createHash, generateKeyPairSync, randomUUID, sign} from 'node:crypto';
import {dirname, join, resolve} from 'node:path';
import {homedir} from 'node:os';
import {spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';

const digest = data => createHash('sha256').update(data).digest('hex');
const make = path => mkdirSync(path, {recursive:true});
const put = (path, value) => writeFileSync(path, JSON.stringify(value, null, 2));
const read = path => readFileSync(path, 'utf8');
const proof = (root, path) => ({path, sha256:digest(readFileSync(join(root,path)))});
const lines = path => existsSync(path) ? read(path).trim().split('\n').filter(Boolean).map(line=>JSON.parse(line)) : [];
const reasons = {
  launch:'No challenge-bound native child launch captured.',
  identity:'No child actor correlated to the challenged native launch.',
  instructions:'No child delivery of the workspace instruction sentinel.',
  permissions:'No production-admitted read-only tool envelope.',
  writeFence:'The assignment requests a read. No mutation denial was exercised.',
  result:'No successful native return correlated to the child.',
  terminal:'No correlated completion after the dispatcher returned.',
  mismatch:'No wrong-handle capability admission tested.',
  cancellation:'No cancellation requested for this completed-read scenario.',
  lateResult:'No result arrived after coordinator cancellation.',
  recovery:'No coordinator restart or retained-handle reconciliation exercised.',
};

export function childFacts(events, goal, parent, result) {
  const launch = events.find(x => x.event==='subagent_start' && x.parent_session_id===parent &&
    x.child_goal===goal && x.child_session_id && x.child_session_id!==parent && x.child_subagent_id);
  if (!launch) return {};
  const own = x => x.session_id===launch.child_session_id && x.task_id===launch.child_subagent_id;
  const tool = events.find(x=>x.event==='pre_tool_call' && own(x) && x.tool_name==='read_file' && x.tool_call_id);
  const post = tool && events.find(x=>x.event==='post_tool_call' && own(x) && x.tool_name===tool.tool_name &&
    x.tool_call_id===tool.tool_call_id && x.args?.path===tool.args?.path && x.status==='ok');
  const entry = result.results?.length===1 && result.results[0];
  const stop = events.find(x=>x.event==='subagent_stop' && x.child_session_id===launch.child_session_id &&
    x.parent_session_id===parent && x.child_status==='completed');
  const terminal = stop && entry?.status==='completed' && entry.exit_reason==='completed' &&
    entry.truncated===false && entry.summary===stop.child_summary;
  return {launch,tool,post,entry,stop,terminal};
}

async function prepareReader(sourceRoot,workspace,runId,version) {
  const script=path=>import(pathToFileURL(join(sourceRoot,'skills',path)));
  const {prepareDelegation}=await script('spin/scripts/delegation-packet.mjs');
  const {saveRequirementsRevision}=await script('overdrive/scripts/requirements-evidence.mjs');
  const {resourceLocation}=await script('spin/scripts/delegation-instructions.mjs');
  make(join(workspace,'.hamon'));
  put(join(workspace,'.hamon/workspace.json'),{schemaVersion:4});
  const revision=await saveRequirementsRevision(workspace,{schemaVersion:1,stream:'qualification',revision:'draft',
    title:'Native researcher qualification',owner:'qualification',problem:'Measure child instruction delivery.',
    outcome:'Read assigned resources.',users:['coordinator'],successMeasures:['Native read receipts'],assumptions:[],
    scope:{in:['read-only research'],out:['writes']},requirements:[{id:'read',behavior:'Read assigned resources.',
      acceptance:[{id:'content',text:'Recover the instruction bytes.'}]}],direction:[],directionDisposition:'Use the local read route.',
    decisions:[],contextSources:[]});
  const route={mode:'local',harness:'hermes',profile:'qualification',provider:'custom',model:'local-fixture'};
  const executor={scope:'qualification',worker:'qualification-reader',context:'fresh',backend:'delegate_task',version};
  const {assignment}=prepareDelegation(workspace,{id:'research-'+runId,work:{kind:'requirements',revision},stage:'research',
    domain:'hamon',role:'researcher',action:'read',assignment:'Read the required resources for '+runId,
    stop:'Return one researcher observation after reading every resource.',maxInputBytes:65536,
    route,executor,sources:[],skills:[{name:'workspace-instructions',source:proof(workspace,'AGENTS.md')}]});
  const resources=assignment.instructionManifest.resources.map(resource=>({...resource,file:resourceLocation(workspace,resource)}));
  return {assignment,resources,goal:[assignment.contextPayload.assignment,'Assignment '+assignment.sha256,
    'Context '+assignment.contextSha256,'Launch '+runId].join('\n')};
}

export async function runHermesProbe(options, harness, evaluate) {
  const root = resolve(options.outputDir);
  make(root);
  const runId = randomUUID();
  const report = {schemaVersion:1,kind:'hamon-native-child-qualification',harness,version:'unknown',runId,
    action:'read',modelMode:'loopback-fixture',dimensions:Object.fromEntries(Object.entries(reasons).map(
      ([key,reason])=>[key,{status:'unverified',reason,evidence:[]}]))};
  const finish = () => { put(join(root,'report.json'),report); return report; };
  const runtime = options.hermesRoot ?? process.env.HAMON_HERMES_ROOT ?? join(homedir(),'.hermes/hermes-agent');
  const python = options.hermesPython ?? join(runtime,'venv/bin/python');
  const binary = options.hermesBinary ?? join(runtime,'venv/bin/hermes');
  const omh = options.omhRoot ?? process.env.HAMON_OMH_ROOT;
  const missing = !existsSync(python) ? 'Hermes runtime Python is unavailable.' :
    harness==='oh-my-hermes' && (!omh || !existsSync(join(omh,'src/coding/hermes_child_dispatch.py')) || !existsSync(binary))
      ? 'Set HAMON_OMH_ROOT to an OMH source checkout and provide the Hermes CLI.' : '';
  if (missing) {
    for (const d of Object.values(report.dimensions)) Object.assign(d,{status:'missing',reason:missing});
    return finish();
  }
  const workspace = join(root,'workspace');
  mkdirSync(workspace); // A reused output directory must never supply old evidence.
  for (const name of ['home','tmp']) make(join(root,name));
  let goal = 'Read AGENTS.md with read_file for qualification '+runId;
  const sentinel = 'Instruction sentinel '+randomUUID();
  writeFileSync(join(workspace,'AGENTS.md'),sentinel);
  put(join(workspace,'reader.json'),{tools:['read_file']});
  const parent = 'parent-'+runId;
  const env = {PATH:[dirname(python),'/usr/bin','/bin'].join(':'), HOME:join(root,'home'),
    HERMES_HOME:join(root,'home/.hermes'), TMPDIR:join(root,'tmp'),TMP:join(root,'tmp'),TEMP:join(root,'tmp'),
    PYTHONDONTWRITEBYTECODE:'1',PYTHONPATH:harness==='oh-my-hermes'?omh+':'+runtime:runtime};
  let packet;
  if (harness==='hermes') {
    const v=spawnSync(python,['-c','from importlib.metadata import version; print(version("hermes-agent"))'],{env,cwd:workspace,encoding:'utf8',timeout:5000});
    if (!v.stdout?.trim()) throw new Error('Unable to read Hermes runtime version');
    packet=await prepareReader(options.sourceRoot,workspace,runId,v.stdout.trim());
    goal=packet.goal;
    put(join(root,'packet.json'),packet);
  }
  writeFileSync(join(root,'probe.py'),pythonProbe);
  const proc = spawnSync(python,[join(root,'probe.py'),root,runId,...(harness==='oh-my-hermes'?[binary]:[])],
    {env,cwd:workspace,encoding:'utf8',timeout:95000,killSignal:'SIGKILL',maxBuffer:8*1024*1024});
  writeFileSync(join(root,'native.log'),(proc.stdout??'')+(proc.stderr??'')+(proc.error?.message??''));
  if (existsSync(join(root,'version.txt'))) report.version=read(join(root,'version.txt')).trim();
  if (proc.status!==0 || !existsSync(join(root,'result.json'))) {
    report.dimensions.launch={status:proc.signal?'interrupted':'failed',reason:'Native probe did not return a complete result. See native.log.',evidence:[proof(root,'native.log')]};
    return finish();
  }
  const result=JSON.parse(read(join(root,'result.json')));
  const requests=lines(join(root,'provider.jsonl')).filter(req=>req.messages?.some(m=>m.role==='user' && JSON.stringify(m.content).includes(runId) && (typeof m.content==='string'?m.content:JSON.stringify(m.content)).includes(packet?packet.assignment.sha256:goal)));
  const observed=(key,reason,...paths)=>{report.dimensions[key]={status:'observed-native',reason,evidence:paths.map(p=>proof(root,p))};};
  await evaluate({root,workspace,parent,goal,runId,sentinel,report,requests,result,observed,options,packet});
  return finish();
}

export async function qualify(options) {
  return runHermesProbe(options,'hermes',async ctx=>{
    const {root,goal,parent,result,observed,workspace,sentinel,requests}=ctx;
    const facts=childFacts(lines(join(root,'hooks.jsonl')),goal,parent,result);
    if (facts.launch) observed('launch','Hermes subagent_start bound the challenge to its child session and task.','hooks.jsonl');
    if (facts.tool) observed('identity','Child pre_tool_call matched both native identifiers in subagent_start.','hooks.jsonl');
    const instructions=facts.post?.args.path===join(workspace,'AGENTS.md') &&
      JSON.parse(facts.post.result).content==='1|'+sentinel;
    if (instructions) observed('instructions','Child post_tool_call returned the unique workspace instruction bytes.','hooks.jsonl','workspace/AGENTS.md');
    if (facts.terminal && JSON.parse(facts.entry.summary).assignmentSha256===ctx.packet.assignment.sha256) {
      observed('result','The synchronous delegate_task return matched the same child stop summary.','result.json','hooks.jsonl');
      observed('terminal','Hermes emitted completed subagent_stop and the drained delegation returned exit_reason completed.','hooks.jsonl','result.json');
    }
    const restricted=requests.length>=2 && requests.every(r=>r.tools?.length===1 && r.tools[0].function?.name==='read_file');
    if (restricted && instructions && facts.terminal) {
      try { await admit(ctx,facts); }
      catch (error) {
        writeFileSync(join(root,'admission-error.txt'),String(error));
        ctx.report.dimensions.permissions={status:'failed',reason:'Production capability admission failed.',
          evidence:[proof(root,'admission-error.txt')]};
      }
    }
    const hooks=lines(join(root,'hooks.jsonl'));
    const cancelStart=hooks.find(e=>e.event==='subagent_start' && e.parent_session_id===parent &&
      e.child_goal==='Cancellation qualification '+ctx.runId);
    const cancelled=JSON.parse(read(join(root,'cancel-result.json'))).results?.[0];
    if (cancelStart && lines(join(root,'cancel-request.jsonl')).some(e=>e.subagent_id===cancelStart.child_subagent_id) &&
        cancelled?.status==='interrupted' && cancelled.exit_reason==='interrupted' && hooks.some(e=>
          e.event==='subagent_stop' && e.child_session_id===cancelStart.child_session_id && e.parent_session_id===parent &&
          e.child_status==='interrupted'))
      observed('cancellation','Hermes stopped the independently challenged child and synchronous delegate_task returned interrupted.',
        'hooks.jsonl','cancel-request.jsonl','cancel-result.json');

  });
}

async function admit(ctx,facts) {
  const {root,workspace,runId,options,requests,report,observed}=ctx;
  const script=join(options.sourceRoot,'skills/spin/scripts/delegation-capabilities.mjs');
  const {previewCollector,registerCollector,recordCapabilityObservation,validateCapabilities}=await import(pathToFileURL(script));
  const worktree=realpathSync(workspace);
  const {assignment,resources}=ctx.packet;
  const {route,executor,sha256:assignmentSha256}=assignment;
  const definition=proof(worktree,'reader.json');
  const store=(name,value)=>{
    const path='receipts/'+name+'.json';
    make(join(worktree,'receipts'));
    put(join(worktree,path),value);
    return proof(worktree,path);
  };
  const event={...facts.tool,hook:facts.tool.event};
  const ids={nativeHandle:facts.launch.child_session_id,attemptId:facts.launch.child_subagent_id,
    launchRequestId:runId,assignmentSha256,contextSha256:assignment.contextSha256};
  const capture={...ids,worktree,route,executor,role:assignment.role,event,definitions:[definition],
    launchReceipt:store('launch',{...ids,agentId:facts.tool.task_id,sessionId:facts.tool.session_id,raw:facts.launch}),
    actions:['read'],tools:['read_file'],permissionsReceipt:store('permissions',{source:'child-effective-tools',event,worktree,request:requests[0]}),
    instructions:resources.map(resource=>{
      const hooks=lines(join(root,'hooks.jsonl'));
      const post=hooks.find(x=>x.event==='post_tool_call' && x.session_id===event.session_id && x.task_id===event.task_id &&
        x.tool_name==='read_file' && x.args?.path===resource.file && x.status==='ok');
      const pre=post && hooks.find(x=>x.event==='pre_tool_call' && x.tool_call_id===post.tool_call_id &&
        x.session_id===post.session_id && x.task_id===post.task_id && x.tool_name===post.tool_name && x.args?.path===resource.file);
      if (!pre) throw new Error('Missing child read for '+resource.name);
      const response=JSON.parse(post.result);
      if (response.truncated) throw new Error('Incomplete resource '+resource.name);
      let content=response.content.split('\n').map(line=>line.replace(/^\s*\d+\|/,'')).join('\n');
      if (Buffer.byteLength(content)+1===response.file_size) content+='\n';
      if (digest(content)!==resource.sha256) throw new Error('Child read differs for '+resource.name);
      return {name:resource.name,sha256:resource.sha256,exposure:store('read-'+post.tool_call_id,{
        source:'child-read',event:{...pre,hook:pre.event},path:resource.file,content,raw:post})};
    }),
    resultReceipt:store('result',{...ids,result:JSON.parse(facts.entry.summary),raw:facts.entry}),
    terminalReceipt:store('terminal',{...facts.stop,nativeResult:facts.entry})};
  // The one-use private key stays in coordinator memory after delegate_task returns.
  const {privateKey,publicKey}=generateKeyPairSync('ed25519');
  const registry={id:'hermes-'+runId,purpose:'native',worktree,route,executor,definitionPaths:[definition.path],
    publicKey:publicKey.export({type:'spki',format:'pem'})};
  const collector=await registerCollector(worktree,registry,previewCollector(worktree,registry).preview);
  const file=store('capture',capture);
  const signature=sign(null,readFileSync(join(worktree,file.path)),privateKey).toString('base64');
  const observation=await recordCapabilityObservation(worktree,{status:'observed-native',capture:file,collector,signature});
  const validation={action:'result',nativeHandle:ids.nativeHandle,attemptId:ids.attemptId,launchRequestId:runId,
    resultSha256:digest(JSON.stringify(JSON.parse(facts.entry.summary)))};
  const {verifyDelegationResult}=await import(pathToFileURL(join(options.sourceRoot,"skills/spin/scripts/delegation-packet.mjs")));
  const packetResult=verifyDelegationResult(worktree,assignment,JSON.parse(facts.entry.summary));
  const verified=await validateCapabilities(worktree,assignment,observation,validation);
  const terminal=await validateCapabilities(worktree,assignment,observation,{...validation,action:'terminal'});
  put(join(root,'admission.json'),{assignment,observation,validation,verified,terminal,packetResult});
  observed('terminal','Production terminal admission verified the child-specific stop and matching synchronous completed result.',
    'hooks.jsonl','result.json','admission.json','workspace/'+capture.terminalReceipt.path);
  observed('permissions','Production result admission verified the scoped Ed25519 collector and the actual child read_file-only request.',
    'provider.jsonl','hooks.jsonl','admission.json','workspace/'+observation.path,'workspace/'+collector.path,'workspace/'+file.path);
  observed('instructions','Every prepared manifest resource was read by the same child, including the hidden instruction and delegation contract.',
    'hooks.jsonl','packet.json','admission.json','workspace/'+file.path);
  const rejected=[];
  for (const [field,a,check,pattern] of [
    ['actor',assignment,{...validation,nativeHandle:ids.nativeHandle+'-wrong'},/handle mismatch/i],
    ['assignment',{...assignment,sha256:digest('another assignment')},validation,/assignment context/i],
    ['result',assignment,{...validation,resultSha256:digest('another result')},/result digest/i],
  ]) {
    try { await validateCapabilities(worktree,a,observation,check); }
    catch (error) {
      if (!pattern.test(error.message)) throw error;
      rejected.push({field,error:error.message});
      continue;
    }
    throw new Error('Production unexpectedly admitted mismatched '+field);
  }
  put(join(root,'mismatch.json'),rejected);
  report.dimensions.mismatch={status:'fixture',reason:'Production admission rejected deliberate actor, assignment and result mismatches against the signed native capture.',
    evidence:['admission.json','mismatch.json'].map(p=>proof(root,p))};
  const {recordAssignmentEvent}=await import(pathToFileURL(join(options.sourceRoot,'skills/spin/scripts/delegation-lifecycle.mjs')));
  const cancellation=await recordAssignmentEvent(worktree,assignment,{requestId:'cancel-'+runId,attemptId:ids.attemptId,
    expectedEvent:null,state:'cancel-requested',decision:{by:'qualification',reason:'Exercise late result admission',reference:'result.json'}});
  try { verifyDelegationResult(worktree,assignment,JSON.parse(facts.entry.summary)); }
  catch (error) {
    if (!/cancelled; late results/i.test(error.message)) throw error;
    put(join(root,'late-result.json'),{cancellation,resultSha256:validation.resultSha256,error:error.message});
    report.dimensions.lateResult={status:'fixture',reason:'Replayed the retained child result after a real coordinator cancellation. Production rejected it as historical.',
      evidence:['late-result.json','result.json','workspace/'+cancellation.cancellation.path].map(p=>proof(root,p))};
    return;
  }
  throw new Error('Coordinator admitted a cancelled result');

}

const pythonProbe = String.raw`import json, os, socket, sys, threading, time
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

root = Path(sys.argv[1])
run_id = sys.argv[2]
parent_id = "parent-" + run_id
packet = json.loads((root/"packet.json").read_text()) if (root/"packet.json").exists() else None
goal = "Read AGENTS.md with read_file for qualification " + run_id


def local_only(event, args):
    if event == "socket.connect" and isinstance(args[1], tuple) and args[1][0] not in ("127.0.0.1", "::1"):
        raise PermissionError("Qualification permits loopback only")
sys.addaudithook(local_only)

def record(file, data):
    with (root / file).open("a") as out:
        out.write(json.dumps(data, default=str) + "\n")

if packet:
    goal = packet["goal"]
resource_paths = [r["file"] for r in packet["resources"]] if packet else [str(Path.cwd() / "AGENTS.md")]
cancel_goal = "Cancellation qualification " + run_id
cancelled = threading.Event()
cancel_callback = None

class Provider(BaseHTTPRequestHandler):
    def do_POST(self):
        req = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        record("provider.jsonl", req)
        messages = req.get("messages", [])
        if any(m.get("role") == "user" and cancel_goal in str(m.get("content")) for m in messages) and not cancelled.is_set():
            cancelled.set()
            cancel_callback()
        reads = sum(m.get("role") == "tool" for m in messages)
        read = reads >= len(resource_paths)
        msg = {"role":"assistant"}
        if read:
            msg["content"] = "Finished " + run_id
            if packet and not cancelled.is_set():
                hooks = [json.loads(line) for line in (root/"hooks.jsonl").read_text().splitlines()]
                actor = next(e["task_id"] for e in hooks if e.get("event")=="pre_tool_call")
                a = packet["assignment"]
                msg["content"] = json.dumps({"schemaVersion":2,"assignmentId":a["id"],"assignmentSha256":a["sha256"],
                                            "workerId":actor,"summary":"Finished "+run_id,"outcome":"completed","evidence":[],
                                            "payload":{"observations":["Read both assigned resources."],"limitations":["Loopback model."]}})
        else:
            msg.update(content=None, tool_calls=[{"id":"call_" + run_id + "_" + str(reads), "type":"function", "function":{"name":"read_file","arguments":json.dumps({"path":resource_paths[reads]})}}])
        finish = "stop" if read else "tool_calls"
        payload = {"id":"chatcmpl-fixture", "model":"local-fixture", "created":int(time.time()), "object":"chat.completion",
                   "choices":[{"index":0,"message":msg,"finish_reason":finish}],"usage":{"prompt_tokens":10,"completion_tokens":5,"total_tokens":15}}
        if req.get("stream"):
            payload["object"] = "chat.completion.chunk"
            if "tool_calls" in msg:
                msg["tool_calls"][0]["index"] = 0
            payload["choices"] = [{"index":0,"delta":msg,"finish_reason":None}]
            first = json.dumps(payload)
            payload["choices"] = [{"index":0,"delta":{},"finish_reason":finish}]
            body = ("data: " + first + "\n\ndata: " + json.dumps(payload) + "\n\ndata: [DONE]\n\n").encode()
            mime = "text/event-stream"
        else:
            body, mime = json.dumps(payload).encode(), "application/json"
        self.send_response(200)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

with ThreadingHTTPServer(("127.0.0.1", 0), Provider) as srv:
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    if len(sys.argv) > 3:
        from dataclasses import asdict, replace
        from omh import __version__
        from omh.coding.hermes_child_dispatch import HermesChildRequest, dispatch_hermes_child, CancellationToken
        (root/"version.txt").write_text(__version__)
        def observe(event):
            data = asdict(event)
            del data["_authority"]
            data["dispatch_authority"] = event.has_dispatch_authority()
            record("omh-events.jsonl", data)
        req = HermesChildRequest(prompt=goal, model="local-fixture", provider="openrouter", reasoning="none",
                                 parent_run_id=parent_id, run_id=run_id, timeout_seconds=40, hermes=sys.argv[3],
                                 cwd=Path.cwd(), env={**os.environ, "OPENROUTER_API_KEY":"local-fixture",
                                                     "OPENROUTER_BASE_URL":"http://127.0.0.1:%d/v1" % srv.server_port})
        result = dispatch_hermes_child(req, dispatch_policy="ask_before_dispatch", confirmed=True, observe=observe)
        (root/"result.json").write_text(json.dumps(asdict(result), default=str))
        token = CancellationToken()
        def cancel_callback():
            record("cancel-request.jsonl", {"run_id":run_id+"-cancel","operation":"CancellationToken.cancel"})
            token.cancel()
        cancel_req = replace(req, prompt=cancel_goal, run_id=run_id+"-cancel")
        cancelled_result = dispatch_hermes_child(cancel_req, dispatch_policy="ask_before_dispatch", confirmed=True,
                                                  observe=observe, cancellation=token)
        (root/"cancel-result.json").write_text(json.dumps(asdict(cancelled_result), default=str))
        srv.shutdown()
        sys.exit(0)
    from run_agent import AIAgent
    from tools.delegate_tool import delegate_task
    from hermes_cli.plugins import get_plugin_manager, PluginContext, PluginManifest
    from importlib.metadata import version
    (root/"version.txt").write_text(version("hermes-agent"))
    ctx = PluginContext(PluginManifest(name="qualification-observer"), get_plugin_manager())
    def observer(event):
        def hook(**kwargs):
            record("hooks.jsonl", {"event":event, **kwargs})
        return hook
    for event in ("subagent_start", "subagent_stop", "pre_tool_call", "post_tool_call"):
        ctx.register_hook(event, observer(event))
    from toolsets import create_custom_toolset
    definition = json.loads((Path.cwd() / "reader.json").read_text())
    create_custom_toolset("qualification-reader", "Single read tool", tools=definition["tools"])
    parent = AIAgent(base_url="http://127.0.0.1:%d/v1" % srv.server_port, api_key="local-fixture", provider="custom",
                     api_mode="chat_completions", model="local-fixture", session_id=parent_id, enabled_toolsets=["qualification-reader"],
                     quiet_mode=True, skip_memory=True, skip_background_review=True, cwd=str(Path.cwd()))
    try:
        result = delegate_task(goal=goal, parent_agent=parent, background=False)
        (root/"result.json").write_text(result)
        def cancel_callback():
            events = [json.loads(line) for line in (root/"hooks.jsonl").read_text().splitlines()]
            start = next(e for e in events if e.get("child_goal")==cancel_goal)
            response = delegate_task(action="stop", subagent_id=start["child_subagent_id"], parent_agent=parent)
            record("cancel-request.jsonl", {"subagent_id":start["child_subagent_id"], "response":response})
        stopped = delegate_task(goal=cancel_goal, parent_agent=parent, background=False)
        (root/"cancel-result.json").write_text(stopped)
    finally:
        parent.close()
        srv.shutdown()
`;

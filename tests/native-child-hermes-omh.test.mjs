import test from 'node:test';
import assert from 'node:assert/strict';
import { childFacts } from './native-child/hermes.mjs';

test('a parent hook and mismatched stop cannot establish child tool use or completion', () => {
  const facts = childFacts([
    {event:'subagent_start', parent_session_id:'parent', child_session_id:'child', child_subagent_id:'worker', child_goal:'goal'},
    {event:'pre_tool_call', session_id:'parent', tool_name:'read_file', task_id:'task'},
    {event:'subagent_stop', child_session_id:'other', child_status:'completed'},
  ], 'goal', 'parent', {});
  assert.ok(facts.launch);
  assert.ok(!facts.tool);
  assert.ok(!facts.terminal);
});

test('a completed status at the iteration limit is insufficient for terminal evidence',()=>{
  const events=[
    {event:'subagent_start',parent_session_id:'p',child_session_id:'c',child_subagent_id:'t',child_goal:'g'},
    {event:'subagent_stop',parent_session_id:'p',child_session_id:'c',child_status:'completed',child_summary:'s'},
  ];
  const entry={status:'completed',exit_reason:'max_iterations',truncated:true,summary:'s'};
  assert.equal(childFacts(events,'g','p',{results:[entry]}).terminal,false);
  assert.equal(childFacts(events,'g','p',{results:[{...entry,exit_reason:'completed',truncated:false}]}).terminal,true);
});

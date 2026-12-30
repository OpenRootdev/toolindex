import test from 'node:test';
import assert from 'node:assert/strict';
import { run } from '../lib/commands.js';

function capture(toolsByFields) {
  let out = '';
  let err = '';
  const fetchImpl = async url => {
    const u = new URL(url);
    const fields = u.searchParams.get('fields') || '';
    const tools = toolsByFields(fields, u);
    return new Response(JSON.stringify({tools, total: tools.length}), {
      status: 200,
      headers: {'Content-Type': 'application/json'}
    });
  };
  return {
    stdout: {write: s => { out += s; }},
    stderr: {write: s => { err += s; }},
    fetchImpl,
    text: () => ({out, err})
  };
}

test('search without --fields formats full human-readable tool line', async () => {
  const io = capture(() => [{
    id: 'pg-mcp',
    name: 'Postgres MCP',
    type: 'MCP server',
    category: 'Data',
    open_source: true,
    summary: 'Query PostgreSQL databases safely from any AI agent.'
  }]);
  const code = await run(['search', 'mcp', '--limit', '1', '--server', 'https://toolindex.org'], io);
  assert.equal(code, 0, io.text().err);
  const firstLine = io.text().out.trim().split('\n')[0];
  assert.equal(firstLine, 'pg-mcp | Postgres MCP [MCP server · Data · OSS] — Query PostgreSQL databases safely from any AI agent.');
});

test('search --fields prints only returned fields without undefined', async () => {
  const cases = [
    {
      fields: 'id',
      tool: {id: 'india-property-register-mcp-server-6975e178'},
      check: line => assert.equal(line, 'india-property-register-mcp-server-6975e178')
    },
    {
      fields: 'name',
      tool: {name: 'India Property Register MCP server'},
      check: line => assert.equal(line, 'India Property Register MCP server')
    },
    {
      fields: 'summary',
      tool: {summary: 'Look up any Indian state, district, or taluka.'},
      check: line => assert.equal(line, 'Look up any Indian state, district, or taluka.')
    },
    {
      fields: 'id,summary',
      tool: {id: 'pg-mcp', summary: 'Query PostgreSQL databases safely from any AI agent.'},
      check: line => {
        assert.ok(line.includes('pg-mcp'), `expected id in: ${line}`);
        assert.ok(line.includes('Query PostgreSQL databases safely from any AI agent.'), `expected summary in: ${line}`);
        assert.doesNotMatch(line, /\|\s*[—-]|^\s*[|—]|[|—]\s*$/, `unexpected dangling separator in: ${line}`);
      }
    },
    {
      fields: 'id,type,open_source',
      tool: {id: 'pg-mcp', type: 'MCP server', open_source: true},
      check: line => {
        assert.ok(line.includes('pg-mcp'), `expected id in: ${line}`);
        assert.ok(line.includes('[MCP server · OSS]'), `expected meta bracket in: ${line}`);
        assert.doesNotMatch(line, /\|\s*\[/, `unexpected dangling pipe before meta in: ${line}`);
      }
    },
    {
      fields: 'type,category,open_source',
      tool: {type: 'CLI', category: 'Coding', open_source: false},
      check: line => assert.equal(line, '[CLI · Coding · closed]')
    },
    {
      fields: 'type,summary',
      tool: {type: 'CLI', summary: 'Fast CLI.'},
      check: line => assert.equal(line, '[CLI] — Fast CLI.')
    },
    {
      fields: 'version,url',
      tool: {version: '1.2.0', url: 'https://toolindex.org/tools/pg-mcp/', tags: ['sql'], empty: ''},
      check: line => assert.equal(line, '1.2.0 | https://toolindex.org/tools/pg-mcp/')
    }
  ];

  for (const c of cases) {
    const io = capture(fields => {
      assert.equal(fields, c.fields);
      return [c.tool];
    });
    const code = await run(['search', 'mcp', '--fields', c.fields, '--limit', '1', '--server', 'https://toolindex.org'], io);
    assert.equal(code, 0, io.text().err);
    const {out} = io.text();
    assert.doesNotMatch(out, /\bundefined\b/, `--fields ${c.fields} printed undefined:\n${out}`);
    const firstLine = out.trim().split('\n')[0];
    c.check(firstLine);
  }
});

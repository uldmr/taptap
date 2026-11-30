// The four tools an agent gets. The descriptions carry the point: annotating is done
// by the person in front of the page, so the agent asks, then waits.

const text = (body) => ({
  content: [{ type: 'text', text: body }],
});

const failure = (message) => ({
  isError: true,
  content: [{ type: 'text', text: message }],
});

function summary(submission) {
  const head = [
    `The person pressed Submit on ${submission.title ? `"${submission.title}"` : 'the page'}${
      submission.url ? ` (${submission.url})` : ''
    }, with ${submission.count || 0} annotation${submission.count === 1 ? '' : 's'}.`,
    '',
  ].join('\n');
  return head + submission.prompt;
}

export function makeTools(bridge) {
  return [
    {
      name: 'annotate',
      description: [
        "Turn on taptap's annotation mode in the person's own Chrome, so they can point at what",
        'should change. They tap elements, write a request for each, and press Submit; nothing is',
        'sent until they do. Call `annotations_wait` after this to receive the result.',
        '',
        'Pass `url` to annotate an open tab with that page or, when none is open, a new tab (it is',
        'put in the "Agent" tab group). Pass `tabId` to pick a specific tab. Use `bridge_status`',
        'first when you need to know which tabs are already in the mode.',
      ].join('\n'),
      inputSchema: {
        type: 'object',
        properties: {
          url: { type: 'string', description: 'Page to annotate; an open tab with it is reused.' },
          tabId: { type: 'number', description: 'A specific tab, instead of a url.' },
          group: { type: 'boolean', description: 'Put a newly opened tab in the "Agent" group (default true).' },
        },
        additionalProperties: false,
      },
      async run(args) {
        if (!args.url && !args.tabId) return failure('Pass `url` or `tabId`.');
        let result;
        try {
          result = await bridge.command('annotate', { url: args.url, tabId: args.tabId, group: args.group });
        } catch (err) {
          return failure(`${err.message}\n\nIf the extension is not connected, call \`bridge_status\`.`);
        }
        return text(
          [
            `Annotation mode is on for ${result.url || `tab ${result.tabId}`}${result.title ? ` — "${result.title}"` : ''}.`,
            '',
            'Ask the person to tap the elements they want changed, write a request for each, and press Submit.',
            'Then call `annotations_wait` — it blocks until they do.',
          ].join('\n'),
        );
      },
    },
    {
      name: 'annotations_wait',
      description: [
        'Wait for the next Submit from the person and return it: the ready-made prompt plus the',
        'structured annotations behind it. Blocks, by default up to 5 minutes. If it times out they are',
        'probably still annotating — call it again rather than giving up. Call `annotate` first.',
      ].join('\n'),
      inputSchema: {
        type: 'object',
        properties: {
          timeoutMs: {
            type: 'number',
            description: 'How long to wait, 1000 to 900000. Default 300000.',
          },
        },
        additionalProperties: false,
      },
      async run(args) {
        const asked = Number(args.timeoutMs) || 300000;
        const timeoutMs = Math.min(Math.max(asked, 1000), 900000);
        try {
          return text(summary(await bridge.nextSubmission(timeoutMs)));
        } catch (err) {
          return failure(
            `${err.message}. Nothing was lost: call \`annotations_wait\` again, or \`bridge_status\` to check the extension is connected.`,
          );
        }
      },
    },
    {
      name: 'annotations_list',
      description: 'Every Submit received in this session, oldest first. Use it to recover a prompt you already got.',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      async run() {
        const all = bridge.submissions();
        if (!all.length) return text('No Submits yet in this session. Call `annotate`, then `annotations_wait`.');
        return text(
          all
            .map((s, i) => {
              const head = `${i + 1}. ${s.url || '(no url)'} · ${s.count} annotation${s.count === 1 ? '' : 's'}`;
              return `${head}\n\n${s.prompt}`;
            })
            .join('\n\n---\n\n'),
        );
      },
    },
    {
      name: 'bridge_status',
      description:
        'Is the taptap extension connected to this machine, which version, and which tabs are in annotation mode. The first thing to check when nothing appears to happen.',
      inputSchema: { type: 'object', properties: {}, additionalProperties: false },
      async run() {
        const connected = bridge.connected();
        const lines = [
          connected
            ? `The extension is connected (version ${bridge.version() || 'unknown'}).`
            : 'The extension has not spoken to this bridge. Open Chrome with taptap loaded; it retries every 30 seconds.',
        ];
        if (!connected) {
          lines.push('', `Bridge: ${bridge.url}`);
          return text(lines.join('\n'));
        }
        try {
          const status = await bridge.command('status', {}, 8000);
          lines.push(`Tabs in annotation mode: ${status.tabs.length}`);
          for (const tab of status.tabs) lines.push(`- ${tab.tabId} · ${tab.url}${tab.active ? ' · focused' : ''}`);
        } catch (err) {
          lines.push(`Tabs in annotation mode: unknown (${err.message})`);
        }
        lines.push('', `Bridge: ${bridge.url}`);
        return text(lines.join('\n'));
      },
    },
  ];
}

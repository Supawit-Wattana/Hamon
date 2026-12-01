export function renderPlanDocument(markdown, {outline = true} = {}) {
  const article = document.createElement('article');
  article.className = 'ov-plan-document';
  const headings = [];
  const lines = markdown.split(/\r\n?|\n/);
  const heading = /^ {0,3}(#{1,6})[ \t]+(.+?)\s*$/;
  const fence = /^ {0,3}(`{3,}|~{3,})/;
  const listItem = /^( *)([-+*]|\d{1,9}[.)])[ \t]+(.*)$/;
  const quote = /^ {0,3}>[ \t]?(.*)$/;
  const rule = /^ {0,3}(?:(?:\*[ \t]*){3,}|(?:-[ \t]*){3,}|(?:_[ \t]*){3,})$/;
  const startsBlock = line => [heading, fence, listItem, quote, rule].some(pattern => pattern.test(line));

  function inline(parent, text) {
    const tokens = /(?<ticks>`+)(?<code>.+?)\k<ticks>|\[(?<label>[^\]]+)\]\((?<url>[^\s)]+)\)|(?<bold>\*\*|__)(?<strong>.+?)\k<bold>|(?<emphasis>\*|_)(?<em>[^*_]+)\k<emphasis>/g;
    let end = 0;
    for (const {index, 0: token, groups} of text.matchAll(tokens)) {
      parent.append(text.slice(end, index));
      end = index + token.length;
      if (groups.label !== undefined) {
        let link;
        try { link = new URL(groups.url); } catch { /* Relative or malformed link. */ }
        if (!['http:', 'https:'].includes(link?.protocol)) {
          parent.append(groups.label);
          continue;
        }
        const anchor = document.createElement('a');
        anchor.href = link.href;
        anchor.target = '_blank';
        anchor.rel = 'noopener noreferrer';
        inline(anchor, groups.label);
        parent.append(anchor);
        continue;
      }
      const formatted = document.createElement(groups.code !== undefined ? 'code' : groups.strong !== undefined ? 'strong' : 'em');
      if (groups.code !== undefined) formatted.textContent = groups.code;
      else inline(formatted, groups.strong ?? groups.em);
      parent.append(formatted);
    }
    parent.append(text.slice(end));
  }

  function cells(line) {
    return line.trim().replace(/^\||(?<!\\)\|$/g, '').split(/(?<!\\)\|/)
      .map(cell => cell.replaceAll('\\|', '|').trim());
  }

  function isTable(index) {
    if (!lines[index].includes('|') || !lines[index + 1]) return false;
    const dividers = cells(lines[index + 1]);
    return cells(lines[index]).length === dividers.length &&
      dividers.every(cell => /^:?-{3,}:?$/.test(cell));
  }

  function list(parent, index) {
    const [, indent, marker] = lines[index].match(listItem);
    const ordered = /^\d/.test(marker);
    const grouping = document.createElement(ordered ? 'ol' : 'ul');
    if (ordered) grouping.start = Number.parseInt(marker, 10);
    parent.append(grouping);
    let item;
    for (; index < lines.length;) {
      const match = lines[index].match(listItem);
      if (!match || match[1].length < indent.length) break;
      if (match[1].length > indent.length && item) {
        index = list(item, index);
        continue;
      }
      if (/^\d/.test(match[2]) !== ordered) break;
      item = document.createElement('li');
      const task = match[3].match(/^\[([ xX])\][ \t]+(.*)$/);
      if (task) {
        item.className = 'ov-plan-task';
        const label = document.createElement('label');
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.disabled = true;
        checkbox.checked = task[1].toLowerCase() === 'x';
        const description = document.createElement('span');
        inline(description, task[2]);
        label.append(checkbox, description);
        item.append(label);
      } else {
        inline(item, match[3]);
      }
      grouping.append(item);
      index += 1;
    }
    return index;
  }

  for (let i = 0; i < lines.length;) {
    const line = lines[i];
    if (!line.trim()) {
      i += 1;
      continue;
    }
    const title = line.match(heading);
    const start = line.match(fence);
    if (title) {
      const level = Math.min(6, Math.max(3, title[1].length + 1));
      const node = document.createElement('h' + level);
      node.tabIndex = -1;
      inline(node, title[2].replace(/[ \t]+#+$/, ''));
      article.append(node);
      headings.push(node);
      i += 1;
    } else if (start) {
      const delimiter = start[1];
      const code = document.createElement('code');
      const block = [];
      const closing = new RegExp('^ {0,3}' + delimiter[0] + '{' + delimiter.length + ',}\\s*$');
      while (++i < lines.length && !closing.test(lines[i])) block.push(lines[i]);
      code.textContent = block.join('\n');
      const pre = document.createElement('pre');
      pre.append(code);
      article.append(pre);
      if (i < lines.length) i += 1;
    } else if (isTable(i)) {
      const width = cells(line).length;
      const wrapper = document.createElement('div');
      wrapper.className = 'ov-plan-table';
      const table = document.createElement('table');
      const head = table.createTHead().insertRow();
      for (const value of cells(line)) {
        const cell = document.createElement('th');
        cell.scope = 'col';
        inline(cell, value);
        head.append(cell);
      }
      const body = table.createTBody();
      for (i += 2; i < lines.length && lines[i].includes('|') && !startsBlock(lines[i]); i += 1) {
        const values = cells(lines[i]);
        const row = body.insertRow();
        for (let column = 0; column < width; column += 1) inline(row.insertCell(), values[column] ?? '');
      }
      wrapper.append(table);
      article.append(wrapper);
    } else if (rule.test(line)) {
      article.append(document.createElement('hr'));
      i += 1;
    } else if (listItem.test(line)) {
      i = list(article, i);
    } else if (quote.test(line)) {
      const block = document.createElement('blockquote');
      const text = [];
      while (i < lines.length && quote.test(lines[i])) text.push(lines[i++].match(quote)[1]);
      inline(block, text.join(' '));
      article.append(block);
    } else {
      const paragraph = document.createElement('p');
      const text = [line];
      while (++i < lines.length && lines[i].trim() && !startsBlock(lines[i]) && !isTable(i)) text.push(lines[i]);
      inline(paragraph, text.join('\n'));
      article.append(paragraph);
    }
  }

  if (outline && headings.length > 1) {
    const navigation = document.createElement('nav');
    navigation.className = 'ov-plan-outline';
    navigation.setAttribute('aria-label', 'Plan contents');
    const label = document.createElement('strong');
    label.textContent = 'Contents';
    navigation.append(label);
    for (const node of headings) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'ov-button ov-icon-label cursor-interaction';
      const glyph = document.createElement('i');
      glyph.className = 'ov-icon';
      glyph.dataset.lucide = 'corner-down-right';
      glyph.setAttribute('aria-hidden', 'true');
      const title = document.createElement('span');
      title.textContent = node.textContent;
      button.append(glyph, title);
      button.addEventListener('click', () => {
        node.focus({preventScroll: true});
        node.scrollIntoView({block: 'start', inline: 'nearest'});
      });
      navigation.append(button);
    }
    article.prepend(navigation);
  }
  return article;
}

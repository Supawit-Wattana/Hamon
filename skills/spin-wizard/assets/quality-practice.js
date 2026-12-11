(() => {
  const lesson = document.getElementById('quality-practice');
  const part = name => lesson.querySelector('[data-practice="' + name + '"]');
  const cases = [
    {
      scenario: 'C1 passed Quality checks. The date filter changed afterward in C2. The accepted requirement still includes both boundary days in UTC.',
      options: ['Advance to Handoff', 'Stay at Quality and verify C2', 'Reopen Plan'],
      answer: 1,
      explanation: 'The checks passed for C1. C2 is a different candidate and needs fresh Quality checks. Keep the saved Quality stage. If a rerun shows the new filter misses the accepted UTC boundary, follow the declared failure route.',
      start: '#architecture?revision=C1&inspector=gates',
    },
    {
      scenario: 'The owner now asks to exclude the UTC end date. The accepted roadmap still says to include both boundary days.',
      options: ['Rerun the same Quality check', 'Amend the plan only', 'Route the change to Roadmap Review'],
      answer: 2,
      explanation: 'Excluding the end date changes the accepted criterion. Hold the saved Quality stage and route the amendment to Roadmap Review. After the new roadmap is accepted, obtain any required plan approval before continuing.',
      start: '#traceability?roadmap=R1&plan=P1',
    },
  ];
  const answers = Array(cases.length).fill(null);
  let index = 0;

  function showFeedback() {
    const current = cases[index];
    const answer = answers[index];
    part('compare').hidden = answer === null || index !== 0;
    part('next').disabled = answer !== current.answer;
    part('feedback').textContent = answer === null ? '' :
      (answer === current.answer ? 'Correct. ' : 'Try again. ') + current.explanation;
  }

  function showCase({navigate = true} = {}) {
    const current = cases[index];
    const finished = !current;
    part('progress').textContent = finished ? 'Practice complete' : 'Case ' + (index + 1) + ' of ' + cases.length;
    part('scenario').textContent = finished ?
      'A changed candidate needs fresh evidence. A changed requirement needs a new roadmap decision.' : current.scenario;
    part('form').hidden = finished;
    part('next').hidden = finished;
    part('back').hidden = index === 0;
    if (finished) {
      part('feedback').textContent = '';
      part('compare').hidden = true;
    } else {
      part('choices').replaceChildren(...current.options.map((text, value) => {
        const label = document.createElement('label');
        const input = document.createElement('input');
        input.type = 'radio';
        input.name = 'choice';
        input.value = value;
        input.required = true;
        input.checked = answers[index] === value;
        label.append(input, document.createTextNode(text));
        return label;
      }));
      part('next').querySelector('span').textContent = index === cases.length - 1 ? 'Finish practice' : 'Next case';
      showFeedback();
      if (navigate && location.hash !== current.start) location.hash = current.start;
    }
    if (navigate) lesson.querySelector('h2').focus();
  }

  part('form').addEventListener('submit', event => {
    event.preventDefault();
    answers[index] = Number(new FormData(event.currentTarget).get('choice'));
    showFeedback();
  });
  part('form').addEventListener('change', () => {
    answers[index] = null;
    showFeedback();
  });
  part('next').addEventListener('click', () => {
    if (answers[index] !== cases[index]?.answer) return;
    index += 1;
    showCase();
  });
  part('back').addEventListener('click', () => {
    index = Math.max(0, index - 1);
    showCase();
  });
  part('reset').addEventListener('click', () => {
    answers.fill(null);
    index = 0;
    showCase();
  });
  document.getElementById('ov-practice-jump').addEventListener('click', () => {
    lesson.scrollIntoView({block: 'start'});
    lesson.querySelector('h2').focus({preventScroll: true});
  });
  showCase({navigate: !location.hash});
})();

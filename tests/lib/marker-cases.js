// One table of part-payment marker inputs, shared by the three readers that must agree: the page's partPaid (tests/page-logic.test.js),
// the backend's partPaid_ and the test page's copy of it (tests/private/mock-behaviour.test.js). [input, words, paid]: `words` is the text
// with the marker taken off, `paid` the amount (0 = no marker: the whole text, trimmed, is the words). A marker counts only at the
// very end, with words before it, and for more than £0, with at most two decimal places and no thousands comma.
module.exports = [
  ['amelia Waitrose (paid 20)', 'amelia Waitrose', 20],
  ['amelia Waitrose (paid 20.00)', 'amelia Waitrose', 20],
  ['amelia Waitrose (paid £20.50)', 'amelia Waitrose', 20.5],
  ['amelia Waitrose (PAID .5)', 'amelia Waitrose', 0.5],
  ['amelia Waitrose (paid £ 3.2)', 'amelia Waitrose', 3.2],
  ['  amelia Waitrose  (paid 7.5)  ', 'amelia Waitrose', 7.5],
  ['amelia X(paid 5)', 'amelia X', 5],
  ['a (paid 5) (paid 3)', 'a (paid 5)', 3],
  ['amelia Waitrose (paid 0)', 'amelia Waitrose (paid 0)', 0],
  ['amelia Waitrose (paid 0.00)', 'amelia Waitrose (paid 0.00)', 0],
  ['(paid 20)', '(paid 20)', 0],
  ['amelia Waitrose (paid 20) x', 'amelia Waitrose (paid 20) x', 0],
  ['amelia (paid 5) Waitrose', 'amelia (paid 5) Waitrose', 0],
  ['amelia Waitrose (paid 5.123)', 'amelia Waitrose (paid 5.123)', 0],
  ['amelia Waitrose (paid -5)', 'amelia Waitrose (paid -5)', 0],
  ['amelia Waitrose (paid 1,000)', 'amelia Waitrose (paid 1,000)', 0],
  ['amelia Waitrose', 'amelia Waitrose', 0],
  ['', '', 0],
];

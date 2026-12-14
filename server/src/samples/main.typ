#set document(title: "Lab 2: Step response")
#set page(numbering: "1")
#set heading(numbering: "1.")
#set math.equation(numbering: "(1)")

#align(center)[
  #text(17pt)[*Lab 2: Step response*] \
  Your name
]

// Welcome! This is a small sample report to play with.
// The preview on the right follows as you type: try changing the title above.
// Lines starting with // are comments, they don't show up in the document.

= Introduction
Writing reports can be fun. This report measures how a first-order system responds to a step input, as described in @astrom2008.

= Theory
A first-order system with time constant $tau$ responds to a unit step as
$ y(t) = 1 - e^(-t \/ tau) $ <step>
After one time constant, @step gives $y(tau) approx 0.63$.
// The toolbar's math and symbol buttons help with formulas.

= Results
@plot shows the measured response, @values a few values.

#figure(
  image("plot.png", width: 70%),
  caption: [Step response with $tau = 1$ s.],
) <plot>
// plot.png is in the file tree on the left. Drag your own images there to upload them.

#figure(
  table(
    columns: 2,
    align: (left, right),
    stroke: none,
    table.hline(),
    table.header[*Time (s)*][*Output*],
    table.hline(stroke: 0.5pt),
    [0], [0.00],
    [1], [0.63],
    [2], [0.86],
    [3], [0.95],
    table.hline(),
  ),
  caption: [Selected measurements.],
) <values>

= Conclusion
- The output reaches 63 % of its final value after one time constant.
- The measurements agree with @step.

// Sources live in refs.bib: cite them with @key.
#bibliography("refs.bib")

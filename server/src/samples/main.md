# Lab 2: Step response

*Your name*

> **Welcome!** This is a small sample report to play with. The preview on the right follows as you type: try changing the title above.

## Introduction

Writing reports can be **fun**. This report measures how a first-order system responds to a step input.[^1]

## Theory

A first-order system with time constant $\tau$ responds to a unit step as

$$
y(t) = 1 - e^{-t/\tau}
$$

After one time constant, $y(\tau) \approx 0.63$. The toolbar's math and symbol buttons help with formulas.

## Results

![Step response with τ = 1 s](plot.png)

*plot.png is in the file tree on the left. Drag your own images there to upload them.*

| Time (s) | Output |
| :------- | -----: |
| 0        |   0.00 |
| 1        |   0.63 |
| 2        |   0.86 |
| 3        |   0.95 |

## To do

- [x] Measure the step response
- [ ] Write the discussion
- [ ] Share the report with your lab partner

[^1]: K. J. Åström and R. M. Murray, *Feedback Systems: An Introduction for Scientists and Engineers*, Princeton University Press, 2008.

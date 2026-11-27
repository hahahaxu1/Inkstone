---
title: Inkstone Comprehensive Fixture
author: Inkstone QA
created: 2026-11-25
typora-copy-images-to: ../assets
typora-root-url: ..
---

# Heading One

## Heading Two

### Heading Three

#### Heading Four

##### Heading Five

###### Heading Six

A paragraph with **strong**, *emphasis*, ~~strikethrough~~, <u>underline</u>, `inline code`, ==highlight==, H~2~O, X^2^, and an [inline link](https://example.com "Example title"). It also contains a :smile: shortcode and an autolink: https://example.com.

> A blockquote with **inline formatting**.
>
> > A nested quote.

> [!NOTE]
> A GitHub alert block used by the fixture.

- Bullet one
- Bullet two
  - Nested bullet
    1. Nested ordered item
    2. Another nested ordered item

1. Ordered one
2. Ordered two
3. Ordered three

- [ ] Open task
- [x] Completed task

---

```css
.page {
  max-width: 760px;
  margin: 0 auto;
}
```

```python
def quiet_page(words: list[str]) -> str:
    return " ".join(word for word in words if word)
```

Inline math: $E = mc^2$.

$$
\int_0^t f(\tau)\,d\tau = F(t) - F(0)
$$

\[
\alpha + \beta = \gamma
\]

```math
\mathbf{V}_1 \times \mathbf{V}_2 =
\begin{vmatrix}
\mathbf{i} & \mathbf{j} & \mathbf{k}
\end{vmatrix}
```

| Layer | Purpose | Spacing |
| :--- | :---: | ---: |
| H1 | Article title | 48 / 18 |
| H2 | Section title | 36 / 14 |
| Body | Continuous reading | 0 / 28 |

![Inkstone test plate](../assets/inkstone-test-plate.svg "Deterministic local image")

<div class="html-fixture">
  <p>Raw HTML block with a safe <strong>strong</strong> element.</p>
</div>

<video controls src="https://example.com/fixture.mp4"></video>

```mermaid
flowchart LR
  Capture[Capture] --> Edit[Edit] --> Publish[Publish]
```

```sequence
Alice->Bob: Quiet hello
Bob-->Alice: Quiet reply
```

```flow
st=>start: Start
op=>operation: Write
e=>end: End
st->op->e
```

Footnote reference[^quiet].

[^quiet]: Footnote content with a [reference link][ref].

[ref]: https://example.com/reference "Reference title"

[TOC]

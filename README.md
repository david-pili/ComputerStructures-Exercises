# Computation Structures — L01 Interactive Exercises

Standalone interactive exercises supplementing **L01: Basics of Information** from MIT 6.004 (*Computation Structures*). Uses MathJax 3 CDN for LaTeX formula rendering (with graceful offline fallback).

## Topics Covered

1. **Information & Entropy (`c1s1v1`–`c1s1v3`)**
   - **Ex 1:** Uncertainty Narrower — 52-card deck & two-dice roll (36 outcomes) grids, additive $\log_2(N/M)$ information meter, and fractional-bit batching drills.
   - **Ex 2:** Entropy Slider & Distribution Lab — live normalized probability sliders, self-information table, $H(X)$ vs. fixed-length gauge, and target/calculation challenges.
2. **Encodings, Binary/Hex & Two's Complement (`c1s2v1`–`c1s2v3`)**
   - **Ex 3:** Prefix-Code Ambiguity Hunter & Tree Decoder — live SVG binary tree with collision detection, step-by-step bitstream decoder, and collision/fix/decode challenges.
   - **Ex 4:** Bit-Weight & Hex Nibble Converter — clickable 12-bit switches, live power-of-2 sum, 4-bit hex nibble grouping, and random-access offset drills.
   - **Ex 5:** Two's Complement Negation & Adder Workbench — 5-bit/8-bit comparison (Two's Complement vs. Unsigned vs. Signed Magnitude), interactive `~A + 1` stepper, and subtraction/overflow drills.
3. **Variable-Length & Huffman Coding (`c1s3v1`–`c1s3v3`)**
   - **Ex 6:** Interactive Huffman Tree Builder — step-by-step forest merging with SVG tree growth, `0`/`1` branch flipping to test expected-length invariance, and tie-breaking presets.
   - **Ex 7:** Symbol-Blocking & Mini-LZW Explorer — biased-coin block size $k \in \{1, 2, 3\}$ efficiency comparison approaching $H(X)$, pair-entropy challenge, and step-by-step LZW dictionary builder.
4. **Error Detection & Correction (`c1s4v1`–`c1s4v2`)**
   - **Ex 8:** Hamming Distance & 3-Bit Hypercube Explorer — interactive 3-bit cube SVG, pairwise distance matrix, error-sphere overlap visualization, and codebook analyzer drills.
   - **Ex 9:** Interactive 2D Parity Matrix — clickable 3×3 + parity grid with Encode, 1-Bit Correct (including lecture transmissions), and Multi-Bit "Break It" sandbox modes.

## Local Preview

Because the site uses native ES modules (`<script type="module">`), serve it over HTTP rather than `file://`:

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000/` (and `http://localhost:8000/tests.html` for the core unit test suite).

## Deploying to GitHub Pages

1. Push this folder to a GitHub repository.
2. Open **Settings → Pages** in the repository.
3. Under **Build and deployment**, choose **Deploy from a branch**, select `main` and `/ (root)`, and click **Save**.
4. The `.nojekyll` file ensures all static HTML/CSS/JS assets are served directly.

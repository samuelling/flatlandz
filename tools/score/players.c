// The orchestra. Each function plays one part into a buffer (adds to it), slowly and carefully, so that the
// phone only has to mix. Built and called by render.py:
//   gcc -O3 -march=native -ffast-math -shared -fPIC players.c -o players.so -lm
#include <math.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

#define TAU 6.283185307179586
typedef uint32_t u32;
static inline u32 xs(u32 *s) { u32 x = *s; x ^= x << 13; x ^= x >> 17; x ^= x << 5; return *s = x; }
static inline double ru(u32 *s) { return xs(s) * (1.0 / 4294967296.0); }
static inline double rs(u32 *s) { return 2 * ru(s) - 1; }
static inline double rn(u32 *s) { double a = ru(s) + 1e-12, b = ru(s); return sqrt(-2 * log(a)) * cos(TAU * b); }
static inline double hz(double m) { return 440.0 * pow(2, (m - 69) / 12); }
static inline double cl(double x, double a, double b) { return x < a ? a : x > b ? b : x; }
static inline double sm(double a, double b, double x) { double t = cl((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
static inline double db(double x) { return pow(10, x / 20); }
static u32 seedOf(u32 s) { s = s * 2654435761u + 12345u; s ^= s >> 15; if (!s) s = 1; for (int i = 0; i < 8; i++) xs(&s); return s; }

// ---------------------------------------------------------------- a two-pole filter
typedef struct { double b0, b1, b2, a1, a2, x1, x2, y1, y2; } Bq;
static inline double run(Bq *f, double x) { double y = f->b0 * x + f->b1 * f->x1 + f->b2 * f->x2 - f->a1 * f->y1 - f->a2 * f->y2; f->x2 = f->x1; f->x1 = x; f->y2 = f->y1; f->y1 = y; return y; }
static void lp(Bq *f, double fc, double q, double sr) { double w = TAU * fc / sr, c = cos(w), a = sin(w) / (2 * q), n = 1 + a; f->b0 = (1 - c) / 2 / n; f->b1 = (1 - c) / n; f->b2 = f->b0; f->a1 = -2 * c / n; f->a2 = (1 - a) / n; }
static void hp(Bq *f, double fc, double q, double sr) { double w = TAU * fc / sr, c = cos(w), a = sin(w) / (2 * q), n = 1 + a; f->b0 = (1 + c) / 2 / n; f->b1 = -(1 + c) / n; f->b2 = f->b0; f->a1 = -2 * c / n; f->a2 = (1 - a) / n; }
static void bp(Bq *f, double fc, double q, double sr) { double w = TAU * fc / sr, c = cos(w), a = sin(w) / (2 * q), n = 1 + a; f->b0 = a / n; f->b1 = 0; f->b2 = -a / n; f->a1 = -2 * c / n; f->a2 = (1 - a) / n; }

// a decaying sine: amplitude g, time to fall 60 dB
static void mode(float *o, int n, int i0, double sr, double f, double g, double t60, double ph, double att) {
  if (f >= sr * 0.45 || f < 10 || g == 0) return;
  double w = TAU * f / sr, k = exp(-6.9078 / (t60 * sr)), cr = k * cos(w), ci = k * sin(w), re = g * cos(ph), im = g * sin(ph);
  int len = (int)(t60 * 1.25 * sr); if (i0 + len > n) len = n - i0;
  double ka = att > 0 ? exp(-1.0 / (att * sr)) : 0, a = att > 0 ? 1 : 0;
  for (int i = 0; i < len; i++) { double e = 1 - a; a *= ka; if (i0 + i >= 0) o[i0 + i] += (float)(im * e * e); double t = re * cr - im * ci; im = re * ci + im * cr; re = t; }
}

// ================================================================ felt piano
// An upright with the practice felt down. Every partial is three strings that drift against each other, so it falls fast and
// then sings on; the felt takes the top off, and you hear a little of the machine.
void felt(float *o, int n, double sr, double t0, double hold, double m, double v, u32 seed) {
  u32 s = seedOf(seed * 7919u + (u32)(m * 131) + (u32)(t0 * 977));
  double f0 = hz(m) * pow(2, (0.0016 * pow(cl(m - 60, -30, 30), 3) / 30) / 1200), B = 3.4e-4 * pow(2, (m - 60) / 9) + 1.0e-4 * pow(2, (36 - m) / 9);
  double beta = 0.121 + 0.008 * rs(&s), slow = 11.5 * pow(2, -(m - 48) / 21), R = 23.5 - 12 * v, loud = db(-20 + 20 * v) * pow(2, -(m - 60) / 60);
  int i0 = (int)(t0 * sr), off = (int)((t0 + hold) * sr), len = (int)(cl(slow, 1.5, 9) * sr);
  double damp = 0.16 + 0.10 * pow(2, (52 - m) / 14); int tail = (int)(damp * 1.6 * sr), end = off + tail < i0 + len ? off + tail : i0 + len; if (end > n) end = n; if (end <= i0) return;
  int L = end - i0; float *b = calloc(L, sizeof(float));
  double st[3] = { 0, (0.45 + 0.35 * ru(&s)), -(0.35 + 0.3 * ru(&s)) }, w[3] = { 0.64, 0.27, 0.17 }, dk[3] = { 0.30, 0.62, 1.0 }, att = 0.0011 + 0.0012 * pow(2, (48 - m) / 18) + 0.0006 * (1 - v);
  for (int k = 1; k < 60; k++) {
    double f = k * f0 * sqrt(1 + B * k * k); if (f > 9500) break;
    double comb = fabs(sin(M_PI * k * beta)) / sin(M_PI * beta), g = db(-R * pow(f / 1000, 0.92)) * comb / pow(k, 0.55) * db(1.6 * rn(&s)); if (k == 1 && f < 120) g *= pow(f / 120, 1.2);
    if (g < 1e-5) continue;
    double T = slow / (1 + pow(f / 1350, 1.25)) + 0.12, ph = rs(&s) * 0.35;
    for (int j = 0; j < 3; j++) mode(b, L, 0, sr, f * pow(2, st[j] / 1200), g * w[j], T * dk[j] * (1 + 0.12 * rs(&s)), ph + 0.25 * rs(&s), att);
  }
  // the hammer meets wood and felt before it meets string
  double thump = 0.055 + 0.05 * v; for (int k = 0; k < 26; k++) { double f = 72 * pow(1.115, k) * (1 + 0.03 * rs(&s)); mode(b, L, 0, sr, f, thump * pow(2, -fabs(log2(f / 210)) * 0.9) * (0.4 + ru(&s)) * 0.34, 0.05 + 7.0 / f, rs(&s) * 3, 0.0009); }
  Bq a = {0}, c = {0}; lp(&a, 1500 + 1300 * v, 0.6, sr); hp(&c, 350, 0.7, sr); Bq d = {0}; bp(&d, 3100, 0.6, sr); int nn = (int)(0.05 * sr);
  for (int i = 0; i < nn && i < L; i++) b[i] += (float)(run(&c, run(&a, rs(&s))) * 0.060 * v * exp(-i / (0.0032 * sr)) + run(&d, rs(&s)) * 0.0075 * v * exp(-i / (0.011 * sr)));
  // and the damper comes back
  int d0 = off - i0; if (d0 > 0) { double kd = exp(-6.9078 / (damp * sr)), e = 1; for (int i = d0; i < L; i++) { b[i] *= (float)e; e *= kd; } }
  for (int i = 0; i < L; i++) { double fade = L - i < 400 ? (L - i) / 400.0 : 1; o[i0 + i] += (float)(b[i] * loud * fade); }
  free(b);
}

// ================================================================ a wooden bar over a tube, struck with yarn
void bar(float *o, int n, double sr, double t0, double m, double v, u32 seed) {
  u32 s = seedOf(seed * 6151u + (u32)(m * 97) + (u32)(t0 * 991)); int i0 = (int)(t0 * sr); if (i0 >= n) return;
  double f = hz(m) * pow(2, rn(&s) * 1.2 / 1200), T = 1.9 * pow(2, -(m - 48) / 20), g = db(-16 + 16 * v) * pow(2, -(m - 60) / 70), hard = 0.17 + 0.26 * v, at = 0.0016 + 0.0012 * (1 - v), x = 0.5 + 0.25 * rs(&s);
  mode(o, n, i0, sr, f, g * 0.80, T * 0.55, 0, at); mode(o, n, i0, sr, f * 1.0008, g * 0.34, T, 0.5, at * 2.2);      // the bar, and the tube it lends its sound to
  mode(o, n, i0, sr, f * 3.985, g * hard * (0.6 + 0.5 * x), T * 0.13, 0.6, at * 0.5);
  mode(o, n, i0, sr, f * 9.72, g * hard * 0.22 * x, T * 0.035, 1.1, 0.0003);
  mode(o, n, i0, sr, f * 0.5 + 90, g * 0.05, 0.05, rs(&s), 0.0006);
  Bq a = {0}; lp(&a, 1500 + 1500 * v, 0.7, sr); for (int i = 0; i < 0.03 * sr && i0 + i < n; i++) o[i0 + i] += (float)(run(&a, rs(&s)) * g * 0.10 * exp(-i / (0.004 * sr)));
}

// ================================================================ one bowed player
// A line, not notes: pitch, weight and vibrato run on through it, and every player has a hand of their own. The bow makes a
// saw; the box of the instrument makes it a violin, and turns the vibrato into the shimmer you know.
static const double VN[12][3] = { {275,12,.85},{405,13,.42},{460,17,1.0},{548,16,1.05},{700,13,.50},{860,11,.52},{1060,9,.46},{1320,8,.42},{1720,7,.34},{2300,4.0,.46},{2850,4.0,.40},{3500,4.0,.20} };
static const double VC[12][3] = { {102,10,.95},{168,14,.95},{198,14,1.0},{285,12,.62},{395,11,.55},{540,10,.55},{700,9,.42},{920,8,.36},{1250,6,.30},{1650,5,.20},{2150,4.5,.12},{2800,4.5,.05} };
// t0, dur, midi, dyn (0..1), slur: arrays of k notes. kind 0 violin, 1 viola, 2 cello, 3 bass. swell: how much a held note opens in its middle
void bow(float *o, int n, double sr, int k, const double *t0, const double *dur, const double *midi, const double *dyn, const double *slur, int kind, double att, double rel, double swell, double soft, u32 seed) {
  u32 s = seedOf(seed * 104729u + 17u);
  double tune = rn(&s) * 4.6, vr = 5.35 + 0.50 * rn(&s), vd = (kind == 3 ? 5 : kind == 2 ? 10 : 13) * (0.8 + 0.4 * ru(&s)), late = 0.040 * fabs(rn(&s)), size = 1 + 0.035 * rn(&s), press = 1 + 0.12 * rn(&s);
  Bq body[12] = {0}, top = {0}, top2 = {0}, low = {0}, na = {0}, nb = {0}, nh = {0}; double g[12], was = 0;
  for (int i = 0; i < 12; i++) { const double *r = kind < 2 ? VN[i] : VC[i]; double fs = size * (kind == 1 ? 0.76 : kind == 3 ? 0.60 : 1); bp(&body[i], r[0] * fs * (1 + 0.02 * rn(&s)), r[1], sr); g[i] = r[2] * (i & 1 ? -1 : 1) * (1 + 0.15 * rn(&s)); }
  double roof = (kind == 0 ? 6200 : kind == 1 ? 4700 : kind == 2 ? 3700 : 1700) * soft; lp(&top, roof, 0.62, sr); lp(&top2, roof * 1.5, 0.6, sr); hp(&low, kind == 3 ? 38 : kind == 2 ? 60 : kind == 1 ? 115 : 170, 0.7, sr);
  bp(&na, kind < 2 ? 2600 : 1500, 0.6, sr); lp(&nb, 5200, 0.7, sr); hp(&nh, kind < 2 ? 1300 : 700, 0.7, sr);
  double ph = ru(&s), vp = ru(&s), amp = 0, p = midi[0], drift = 0, vdr = 0, jit = 0, cyc = 1, sway = 0, grit = 0; int j = 0, C = 32; double born = t0[0] + late, bite = 0;
  double own = rn(&s) * 3.0, lag = late;
  for (int i = (int)(t0[0] * sr); i < n; i += C) {
    double t = i / sr - lag;
    while (j + 1 < k && t >= t0[j + 1]) { j++; own = rn(&s) * 3.5; lag = late + 0.012 * fabs(rn(&s)); if (slur[j] < 0.5) { born = t0[j]; bite = 1; } }
    if (t > t0[k - 1] + dur[k - 1] + rel * 7) break;
    double u = (t - t0[j]) / dur[j], on = t >= t0[j] && t < t0[j] + dur[j], goal = on ? dyn[j] * (1 - swell + swell * 1.6 * sin(M_PI * cl(u, 0, 1)) * (1.15 - 0.3 * u)) : 0;
    if (on && slur[j] < 0.5 && t - born < 0.03 && j > 0) goal *= 0.55;                          // the bow turns round
    was = amp; double ka = 1 - exp(-C / (sr * (goal > amp ? att * 0.42 : rel * 0.42))); amp += (goal - amp) * ka;
    double kp = 1 - exp(-C / (sr * (slur[j] > 0.5 ? 0.021 : 0.006))); p += (midi[j] - p) * kp;
    drift += -drift * C / (sr * 0.7) + 2.6 * sqrt(2.0 * C / (sr * 0.7)) * rn(&s); vdr += -vdr * C / (sr * 0.5) + 0.25 * sqrt(2.0 * C / (sr * 0.5)) * rn(&s); bite *= exp(-C / (sr * 0.05)); sway += -sway * C / (sr * 0.16) + 0.10 * sqrt(2.0 * C / (sr * 0.16)) * rn(&s); grit += -grit * C / (sr * 0.09) + 0.45 * sqrt(2.0 * C / (sr * 0.09)) * rn(&s);
    vp += vr * (1 + 0.12 * vdr) * C / sr; double vib = vd * (1 + 0.4 * vdr) * sm(0.10, 0.55, t - born) * sin(TAU * vp);
    double inc = hz(p) * pow(2, (tune + own + drift + vib) / 1200) / sr, edge = 0.5 + 0.5 * cl(amp, 0, 1);
    for (int q = 0; q < C && i + q < n; q++) {
      double in = inc * (1 + jit), A = (was + (amp - was) * q / C) * (1 + cl(sway, -0.35, 0.35)); ph += in; if (ph >= 1) { ph -= 1; jit = 0.0022 * rn(&s); cyc = 1 + 0.05 * rn(&s); }
      double y = 2 * ph - 1; if (ph < in) { double z = ph / in; y -= z + z - z * z - 1; } else if (ph > 1 - in) { double z = (ph - 1) / in; y -= z * z + z + z + 1; }
      double hiss = run(&nh, run(&nb, run(&na, rs(&s)))) * (0.35 + 0.65 * ph) * (0.17 * (1 + cl(grit, -0.8, 1.6)) + 0.32 * bite), x = (y * cyc * press + hiss) * A, v = 0.10 * x;
      for (int r = 0; r < 12; r++) v += run(&body[r], x) * g[r];
      v = run(&low, run(&top2, run(&top, v))); o[i + q] += (float)(v * edge);
    }
  }
}

// ================================================================ one horn
// Harmonics whose balance follows the breath: quiet is round, louder opens. So an attack blooms by itself.
void horn(float *o, int n, double sr, int k, const double *t0, const double *dur, const double *midi, const double *dyn, const double *slur, double att, double rel, u32 seed) {
  u32 s = seedOf(seed * 15485863u + 5u); double tune = rn(&s) * 3.2, late = 0.016 * fabs(rn(&s)), amp = 0, p = midi[0], drift = 0, fl = 0, ph[25]; for (int h = 0; h < 25; h++) ph[h] = ru(&s);
  double base = 0; int j = 0, C = 32; double born = t0[0], dip = 0, ga[25] = {0}; Bq na = {0}, nb = {0}; bp(&na, 620, 0.7, sr); lp(&nb, 2200, 0.7, sr);
  for (int i = (int)(t0[0] * sr); i < n; i += C) {
    double t = i / sr - late; while (j + 1 < k && t >= t0[j + 1]) { j++; if (slur[j] < 0.5) born = t0[j]; dip = slur[j] > 0.5 ? 0.42 : 0.85; }
    if (t > t0[k - 1] + dur[k - 1] + rel * 6) break;
    double u = (t - t0[j]) / dur[j], on = t >= t0[j] && t < t0[j] + dur[j], goal = on ? dyn[j] * (0.86 + 0.20 * sin(M_PI * cl(u * 0.9 + 0.05, 0, 1))) : 0; dip *= exp(-C / (sr * 0.028));
    amp += (goal * (1 - dip) - amp) * (1 - exp(-C / (sr * (goal > amp ? att * 0.45 : rel * 0.45)))); p += (midi[j] - p) * (1 - exp(-C / (sr * 0.017)));
    drift += -drift * C / (sr * 0.8) + 2.2 * sqrt(2.0 * C / (sr * 0.8)) * rn(&s); fl += -fl * C / (sr * 0.03) + 0.022 * sqrt(2.0 * C / (sr * 0.03)) * rn(&s);
    double scoop = -28 * exp(-(t - born) / 0.045), f = hz(p) * pow(2, (tune + drift + (t > born ? scoop : -28)) / 1200), D = cl(amp * (1 + fl), 0, 1.2), fc = 430 + 1650 * D * D, a[25];
    for (int h = 1; h < 25; h++) { double fr = f * h; a[h] = fr > 7000 ? 0 : D * db(-12.5 * pow(fr / fc, 1.12) + (fr < 230 ? -7 * (230 - fr) / 120 : 0)) * (h == 1 ? 0.92 : 1); }
    for (int q = 0; q < C && i + q < n; q++) {
      double y = 0, z = (double)q / C, in = f / sr; base += in; base -= floor(base);
      for (int h = 1; h < 25; h++) { double g = ga[h] + (a[h] - ga[h]) * z; if (g > 1e-6) y += g * sin(TAU * (h * base + ph[h])); }
      y += run(&nb, run(&na, rs(&s))) * 0.020 * D; o[i + q] += (float)y;
    }
    memcpy(ga, a, sizeof a);
  }
}

// ================================================================ one singer
// The same idea with a mouth: harmonics under five formants that glide from oo to ah.
typedef struct { double f[5], g[5], b[5]; } Vow;
static const Vow AH[4] = { {{800,1150,2900,3900,4950},{0,-6,-28,-24,-50},{95,110,150,160,180}}, {{780,1130,2800,3500,4950},{0,-5,-24,-34,-58},{90,105,145,160,180}}, {{650,1080,2650,2900,3250},{0,-6,-13,-14,-24},{85,100,130,140,150}}, {{600,1040,2250,2450,2750},{0,-7,-14,-14,-24},{70,85,120,130,140}} };
static const Vow OO[4] = { {{350,720,2700,3800,4950},{0,-15,-38,-42,-60},{70,80,170,180,200}}, {{340,700,2530,3500,4950},{0,-13,-35,-42,-64},{65,80,170,180,200}}, {{350,620,2700,2900,3300},{0,-17,-28,-28,-34},{55,75,130,140,150}}, {{340,560,2400,2675,2950},{0,-18,-34,-32,-38},{50,80,120,130,140}} };
void sing(float *o, int n, double sr, int k, const double *t0, const double *dur, const double *midi, const double *dyn, const double *open, int voice, double att, double rel, u32 seed) {
  u32 s = seedOf(seed * 32452843u + 11u); double tune = rn(&s) * 6, late = 0.05 * fabs(rn(&s)), vr = 5.2 + 0.4 * rn(&s), vd = 16 * (0.6 + 0.8 * ru(&s)), size = 1 + 0.045 * rn(&s), amp = 0, p = midi[0], drift = 0, vp = ru(&s), base = ru(&s), ga[64] = {0}, ph[64], sh = 0, op = open[0];
  for (int h = 0; h < 64; h++) ph[h] = ru(&s); int j = 0, C = 48; double born = t0[0], own = 0; Bq na = {0}, nb = {0}; bp(&na, 1500, 0.5, sr); lp(&nb, 4200, 0.7, sr);
  for (int i = (int)(t0[0] * sr); i < n; i += C) {
    double t = i / sr - late; while (j + 1 < k && t >= t0[j + 1]) { j++; own = 4 * rn(&s); }
    if (t > t0[k - 1] + dur[k - 1] + rel * 6) break;
    double u = (t - t0[j]) / dur[j], on = t >= t0[j] && t < t0[j] + dur[j], goal = on ? dyn[j] * (0.62 + 0.42 * sin(M_PI * cl(u, 0, 1))) : 0;
    amp += (goal - amp) * (1 - exp(-C / (sr * (goal > amp ? att * 0.4 : rel * 0.4)))); p += (midi[j] - p) * (1 - exp(-C / (sr * 0.045))); op += ((on ? open[j] * (0.55 + 0.45 * sin(M_PI * cl(u, 0, 1))) : 0) - op) * (1 - exp(-C / (sr * 0.22)));
    drift += -drift * C / (sr * 0.6) + 5 * sqrt(2.0 * C / (sr * 0.6)) * rn(&s); sh += -sh * C / (sr * 0.05) + 0.05 * sqrt(2.0 * C / (sr * 0.05)) * rn(&s); vp += vr * C / sr;
    double f = hz(p) * pow(2, (tune + own + drift + vd * sm(0.2, 1.0, t - born) * sin(TAU * vp)) / 1200), a[64]; const Vow *A = &AH[voice], *O = &OO[voice]; double F[5], G[5], W[5];
    for (int q = 0; q < 5; q++) { F[q] = (O->f[q] + (A->f[q] - O->f[q]) * op) * size; G[q] = db(O->g[q] + (A->g[q] - O->g[q]) * op); W[q] = O->b[q] + (A->b[q] - O->b[q]) * op; }
    int H = (int)(5200 / f); if (H > 63) H = 63;
    for (int h = 1; h < 64; h++) { if (h > H) { a[h] = 0; continue; } double fr = f * h, z = 0; for (int q = 0; q < 5; q++) { double d = (fr - F[q]) / (W[q] * 0.5); z += G[q] / sqrt(1 + d * d); } a[h] = amp * (1 + sh) * (z + 0.02) * pow(h, -1.05) * (1.0 / (1 + pow(fr / 3200, 2))); }
    for (int q = 0; q < C && i + q < n; q++) {
      double y = 0, z = (double)q / C; base += f / sr; base -= floor(base);
      for (int h = 1; h <= H; h++) y += (ga[h] + (a[h] - ga[h]) * z) * sin(TAU * (h * base + ph[h]));
      y += run(&nb, run(&na, rs(&s))) * 0.040 * amp; o[i + q] += (float)y;
    }
    memcpy(ga, a, sizeof a);
  }
}

// ================================================================ a wet finger on a glass
void glass(float *o, int n, double sr, double t0, double dur, double m, double v, u32 seed) {
  u32 s = seedOf(seed * 49979687u + (u32)(m * 53) + (u32)(t0 * 911)); double f = hz(m), rot = 1.7 + 0.5 * ru(&s), rp = ru(&s), dr = 0, was = 0, ph[4], g[4] = { 1, 0.045, 0.028, 0.006 }, r[4] = { 1, 2, 3, 4 }, amp = 0; for (int i = 0; i < 4; i++) ph[i] = ru(&s);
  double p2 = ru(&s), beat = 0.7 + 0.5 * ru(&s); int C = 48; Bq a = {0}; bp(&a, f * 2.2, 1.2, sr);
  for (int i = (int)(t0 * sr); i < n; i += C) {
    double t = i / sr - t0, on = t < dur, goal = on ? v * (0.8 + 0.2 * sin(M_PI * t / dur)) : 0, last = was; amp += (goal - amp) * (1 - exp(-C / (sr * (on ? 0.20 : 0.42)))); if (!on && amp < 1e-5) break;
    dr += -dr * C / (sr * 1.0) + 1.2 * sqrt(2.0 * C / sr) * rn(&s); rp += rot * C / sr; was = amp * (1 + 0.14 * sin(TAU * rp)); double w = f * pow(2, dr / 1200) / sr;
    for (int q = 0; q < C && i + q < n; q++) {
      double y = 0; for (int h = 0; h < 4; h++) { ph[h] += w * r[h]; ph[h] -= floor(ph[h]); y += g[h] * sin(TAU * ph[h]); }
      p2 += w + beat / sr; p2 -= floor(p2); y = y * 0.75 + 0.32 * sin(TAU * p2) + run(&a, rs(&s)) * 0.018; o[i + q] += (float)(y * (last + (was - last) * q / C));
    }
  }
}

// ================================================================ skins and small things
// a big soft drum: the air behind the skin pulls its modes into near harmony, and the pitch settles as it falls
void drum(float *o, int n, double sr, double t0, double f, double v, double t60, double bend, double hard, u32 seed) {
  u32 s = seedOf(seed * 86028121u + (u32)(t0 * 1009)); int i0 = (int)(t0 * sr); static const double R[9] = { 1, 1.504, 1.742, 2.0, 2.245, 2.494, 2.8, 2.979, 3.462 }, A[9] = { 1, .62, .30, .34, .20, .22, .10, .14, .08 }; double ph[9], a[9], kd[9];
  for (int i = 0; i < 9; i++) { ph[i] = ru(&s) * 0.08; a[i] = A[i] * db(1.5 * rn(&s)) * pow(hard, R[i] - 1); kd[i] = exp(-6.9078 / (t60 / pow(R[i], 0.9) * sr)); }
  Bq l = {0}, h = {0}; lp(&l, 260 + 900 * hard, 0.6, sr); hp(&h, 60, 0.7, sr); double g = db(-14 + 14 * v), nz = 1, kn = exp(-1 / (0.007 * sr)), e = 1, ka = exp(-1 / (0.0022 * sr)), at = 1;
  for (int i = i0; i < n && i - i0 < t60 * 1.3 * sr; i++) { double t = (i - i0) / sr, b = 1 + bend * exp(-t / 0.055), y = 0; at *= ka; for (int q = 0; q < 9; q++) { ph[q] += f * R[q] * b / sr; ph[q] -= floor(ph[q]); y += a[q] * sin(TAU * ph[q]); a[q] *= kd[q]; } y *= (1 - at); y += run(&h, run(&l, rs(&s))) * nz * (0.5 + hard); nz *= kn; (void)e; if (i >= 0) o[i] += (float)(y * g); }
}
// seeds in a gourd: each collision is a tiny knock on the shell
void shake(float *o, int n, double sr, double t0, double len, double v, double f, u32 seed) {
  u32 s = seedOf(seed * 122949823u + (u32)(t0 * 1013)); Bq a = {0}, b = {0}, c = {0}; bp(&a, f, 3.2, sr); bp(&b, f * 1.62, 3.0, sr); lp(&c, f * 1.9, 0.7, sr); double e = 0, x = 0;
  for (int i = (int)(t0 * sr); i < n; i++) { double t = i / sr - t0; if (t > len * 3) break; double push = t < len ? sin(M_PI * t / len) : 0; push *= push; e += (push - e) * (1 - exp(-1 / (0.006 * sr))); if (ru(&s) < 0.055 * e) x += rs(&s); double y = run(&c, run(&a, x) + 0.5 * run(&b, x)); x *= 0.90; if (i >= 0) o[i] += (float)(y * v * e); }
}
// a brush, or a page: air through paper
void brush(float *o, int n, double sr, double t0, double len, double v, double f0, double f1, u32 seed) {
  u32 s = seedOf(seed * 141650939u + (u32)(t0 * 1019)); Bq a = {0}, b = {0}; double g = 1; lp(&b, 5200, 0.6, sr);
  for (int i = (int)(t0 * sr), k = 0; i < n; i++, k++) { double u = cl((i / sr - t0) / len, 0, 1); if (u >= 1) break; if (k % 64 == 0) { bp(&a, f0 * pow(f1 / f0, u), 0.75, sr); g = 0.75 + 0.5 * ru(&s); } double e = pow(fabs(sin(M_PI * pow(u, 0.6))), 1.6); if (i >= 0) o[i] += (float)(run(&b, run(&a, rs(&s))) * e * v * g); }
}

---
title: "ROS ROYCE Retrospective #4: FP16 Erased My Lanes"
date: 2026-12-08 09:00:00 +0900
description: "Half precision made the lane engine three times faster, and blind. How I tracked it down, three ways I tried to save the model, and why a smaller model fixed it."
tags: [retrospective, tensorrt, fp16, segmentation]
series: ROS ROYCE Retrospective
series_part: 4
category: projects
---

## Faster, and blind

At the end of Part 3, every engine finally built on the Jetson. Then I tested them one by one. The detector was fine. The depth model was fine. The lane model ran in 210 ms and found nothing.

> 3편 끝에서 드디어 Jetson에서 엔진이 전부 빌드됐다. 그다음 하나씩 테스트했다. 탐지 모델 정상. 깊이 모델 정상. 차선 모델은 210ms 만에 돌았고, 아무것도 못 찾았다.

```text
Expected: same lanes as on Colab, just faster
Got:      210 ms per frame, zero lanes
```

> 기대: Colab과 같은 차선, 속도만 더 빠르게. 현실: 프레임당 210ms, 차선 0개.

No error. No warning in the logs that said “your model is broken.” The engine loaded, ran, and returned a clean, empty mask. That’s the scary kind of bug.

> 에러도 없었다. 로그에 “모델이 망가졌다”는 경고도 없었다. 엔진은 열렸고, 돌았고, 깨끗하게 빈 마스크를 돌려줬다. 제일 무서운 종류의 버그다.

## Is it really FP16?

All three engines were built with `--fp16`, which makes TensorRT use 16-bit numbers instead of 32-bit. It’s the standard speed trick on a Jetson, and our conversion guide used it for everything. Two models survived it. One didn’t.

> 엔진 세 개 전부 `--fp16`으로 빌드했다. TensorRT가 32비트 대신 16비트 숫자를 쓰게 하는 옵션이다. Jetson에서 속도를 내는 기본 기술이고, 우리 변환 가이드도 모든 모델에 이걸 썼다. 두 모델은 버텼고, 하나는 못 버텼다.

So I rebuilt the lane engine without it. The lanes came back, exactly as on Colab. Culprit found.

> 그래서 차선 엔진을 FP16 없이 다시 빌드했다. 차선이 돌아왔다. Colab과 똑같이. 범인을 찾았다.

But the FP32 engine took 630 ms per frame. Three times slower. We knew what was wrong, and we couldn’t afford the fix.

> 그런데 FP32 엔진은 프레임당 630ms가 걸렸다. 세 배 느렸다. 뭐가 문제인지는 알았는데, 그 해결책을 감당할 수가 없었다.

<details class="note">
<summary>In plain words: what is FP16?</summary>
<p>Computers store decimal numbers in a fixed number of bits. <strong>FP32</strong> uses 32 bits: about 7 digits of precision, and numbers up to roughly 3.4 × 10³⁸. <strong>FP16</strong> uses half that: about 3 digits, and nothing bigger than <strong>65,504</strong>.</p>
<p>Half the bits means half the memory and much faster math on GPUs built for it. The catch: numbers that are too big become infinity, and numbers that are too small lose most of their digits or become 0. For most layers in most models, that’s fine. For some, it isn’t.</p>
<p class="note-ko">컴퓨터는 소수를 정해진 비트 수로 저장한다. FP32는 32비트를 쓴다. 정밀도는 약 7자리, 최대 약 3.4 × 10³⁸까지. FP16은 그 절반이다. 약 3자리, 그리고 65,504보다 큰 수는 못 담는다.</p>
<p class="note-ko">비트가 절반이면 메모리도 절반이고, FP16을 잘 다루는 GPU에서는 계산이 훨씬 빠르다. 대신 너무 큰 수는 무한대가 되고, 너무 작은 수는 자릿수를 대부분 잃거나 0이 된다. 대부분의 모델, 대부분의 레이어에서는 괜찮다. 어떤 레이어에서는 괜찮지 않다.</p>
</details>

## Why only the lane model?

Our lane model was DeepLabV3+ with a ConvNeXt-Tiny backbone. And ConvNeXt has two habits that FP16 doesn’t like.

> 우리 차선 모델은 ConvNeXt-Tiny 백본을 쓴 DeepLabV3+였다. 그리고 ConvNeXt에는 FP16이 싫어하는 버릇이 두 가지 있다.

1. **Very small weights.** Every ConvNeXt block ends with a “layer scale,” a multiplier that starts at 0.000001. Values that small fall below FP16’s normal range. When I built the FP16 engine, trtexec printed warnings that some weights “had the following issues.” My guess is they were pointing at exactly this kind of weight.
2. **LayerNorm.** ConvNeXt normalizes with LayerNorm, which squares values along the way. In FP16, squaring anything above about 256 overflows past 65,504. And on TensorRT 8.4, LayerNorm isn’t one safe built-in step. It gets broken into small math pieces, each one running in FP16.

> 1. 아주 작은 가중치. ConvNeXt 블록은 끝마다 “layer scale”이라는 곱셈 값이 있는데, 0.000001에서 시작한다. 이렇게 작은 값은 FP16의 정상 범위 아래로 떨어진다. FP16 엔진을 빌드할 때 trtexec가 일부 가중치에 “문제가 있다(had the following issues)”는 경고를 찍었다. 내 추측으로는 그 경고가 가리킨 게 바로 이런 가중치였다.
> 2. LayerNorm. ConvNeXt는 LayerNorm으로 값을 정규화하는데, 그 과정에서 값을 제곱한다. FP16에서는 약 256보다 큰 수를 제곱하면 65,504를 넘어 넘쳐 버린다. 그리고 TensorRT 8.4에서는 LayerNorm이 안전한 내장 단계 하나가 아니다. 작은 계산 조각들로 쪼개지고, 그 조각 하나하나가 FP16으로 돈다.

<figure class="diagram">
<img src="/assets/img/posts/fp16-erased-my-lanes/fp16-range.svg" alt="FP16 can only hold numbers between about 0.00006 and 65,504 at full precision">
<figcaption><strong>Where FP16 runs out of room.</strong> ConvNeXt has numbers living at both edges.</figcaption>
</figure>

To be honest, I never proved which of the two did it. Maybe both. What I do know: a model full of tiny multipliers and squared values is exactly the kind of model FP16 can quietly break, and the detector and depth model didn’t have that problem.

> 솔직히 둘 중 뭐가 원인인지 증명하지는 못했다. 둘 다일 수도 있다. 확실히 아는 건 이거다. 아주 작은 곱셈 값과 제곱이 가득한 모델은 FP16이 조용히 망가뜨리기 딱 좋은 모델이고, 탐지 모델과 깊이 모델에는 그런 문제가 없었다.

## Three ways I tried to save ConvNeXt

The lane model was good. It had taken about 14 hours on an A100 to train. So first I tried to keep it.

> 차선 모델 자체는 좋았다. A100으로 학습에 약 14시간이 걸린 모델이었다. 그래서 먼저 이 모델을 살려 보려고 했다.

1. **FP32 everywhere.** It worked, at 630 ms. Too slow.
2. **Mixed precision.** Keep most layers in FP16, but force the problem layers to FP32. I wrote a small script that pulled every layer name out of those trtexec warnings with a regular expression, then built an engine that pinned exactly those layers to FP32. Result: 570 ms. Barely better than full FP32.
3. **INT8.** Even smaller numbers, 8 bits. 200 ms, about the same as FP16. It found a few lanes. Not enough to steer with.

> 1. 전부 FP32. 됐다. 630ms로. 너무 느렸다.
> 2. 혼합 정밀도(mixed precision). 대부분의 레이어는 FP16으로 두고, 문제 레이어만 FP32로 고정한다. trtexec 경고에서 레이어 이름을 정규식으로 전부 뽑아내고, 딱 그 레이어들만 FP32로 묶은 엔진을 만드는 작은 스크립트를 짰다. 결과는 570ms. 전부 FP32와 거의 차이가 없었다.
> 3. INT8. 더 작은 8비트 숫자. 200ms, FP16과 비슷했다. 차선을 몇 개 찾긴 했다. 조향하기엔 턱없이 부족했다.

<details class="note">
<summary>In plain words: what is INT8?</summary>
<p>INT8 stores each number as one of only 256 steps. To make that work, TensorRT first runs some sample images through the model (calibration) to learn each layer’s range, then maps that range onto the 256 steps. It’s very fast, but it’s the roughest approximation of the three. If FP16 already struggled with this model, INT8 was a long shot.</p>
<p class="note-ko">INT8은 숫자 하나를 256단계 중 하나로만 저장한다. 그러려면 TensorRT가 먼저 샘플 이미지를 모델에 몇 장 흘려 보내서(캘리브레이션) 레이어마다 값의 범위를 파악하고, 그 범위를 256단계에 나눠 담는다. 아주 빠르지만, 셋 중 가장 거친 근사다. FP16도 버거워한 모델이라면 INT8은 가능성이 낮았다.</p>
</details>

None of the three fit. The project’s final week was coming, and the Jetson needed a lane model it could actually afford.

> 셋 다 맞지 않았다. 프로젝트 마지막 주가 다가오고 있었고, Jetson에는 감당할 수 있는 차선 모델이 필요했다.

## So we changed the model instead

If the compiler won’t cooperate with the model, change the model. Over one weekend, two teammates retrained the lane model with lighter backbones: MobileNetV3-Large and RegNetY-400MF. Same DeepLabV3+ head, same 960 × 544 input, same 80 epochs. Keeping the input the same meant none of the steering logic had to change.

> 컴파일러가 모델과 맞지 않으면, 모델을 바꾼다. 주말 동안 팀원 두 명이 더 가벼운 백본으로 차선 모델을 다시 학습시켰다. MobileNetV3-Large와 RegNetY-400MF. DeepLabV3+ 헤드도, 960 × 544 입력도, 80 에포크도 그대로. 입력을 그대로 둔 덕분에 조향 로직은 하나도 안 바꿔도 됐다.

Then I built every version on the Jetson and measured:

<figure class="diagram">
<img src="/assets/img/posts/fp16-erased-my-lanes/lane-engines.svg" alt="Lane engine options on the Xavier: only RegNetY in FP16 was both fast and correct">
<figcaption><strong>Every lane engine we built on the Xavier.</strong> Only one was both fast and correct.</figcaption>
</figure>

> 그다음 모든 버전을 Jetson에서 빌드하고 측정했다. 빠르면서 정확한 건 하나뿐이었다.

RegNetY-400MF in FP16: 60 ms, and it found lanes just fine. Ten times faster than the ConvNeXt FP32 engine. MobileNetV3 was about as fast, but in our driving videos it couldn’t hold the steering. So RegNetY went into the final system.

> FP16의 RegNetY-400MF. 60ms, 그리고 차선을 잘 찾았다. ConvNeXt FP32 엔진보다 열 배 빨랐다. MobileNetV3도 속도는 비슷했지만, 우리 주행 영상에서 조향을 제대로 잡지 못했다. 그래서 최종 시스템에는 RegNetY가 들어갔다.

It wasn’t free. Side by side, the new models’ lanes looked a little worse than ConvNeXt’s. But a slightly worse lane at 60 ms beats a perfect lane at 630 ms. At 630 ms, the car has already driven past the lane it’s looking at.

> 공짜는 아니었다. 나란히 놓고 보면 새 모델들의 차선이 ConvNeXt보다 살짝 아쉬웠다. 하지만 60ms짜리 조금 아쉬운 차선이 630ms짜리 완벽한 차선보다 낫다. 630ms면 차는 이미 자기가 보고 있는 차선을 지나가 버린 뒤다.

## Why did the smaller model survive?

My best explanation: RegNetY is a plain convolutional network. It uses BatchNorm instead of LayerNorm, and TensorRT folds BatchNorm into the convolution weights when it builds the engine, so that step disappears. It has no tiny layer scale multipliers. Nothing in it lives near FP16’s edges.

> 내가 내린 가장 그럴듯한 설명. RegNetY는 평범한 합성곱 신경망이다. LayerNorm 대신 BatchNorm을 쓰는데, TensorRT는 엔진을 만들 때 BatchNorm을 합성곱 가중치 안에 접어 넣는다. 그래서 그 단계 자체가 사라진다. 아주 작은 layer scale 곱셈 값도 없다. FP16의 경계 근처에 사는 숫자가 없는 모델이다.

And it’s small. 4.3 million parameters against ConvNeXt-Tiny’s 28.6 million. Less to compute, so it’s fast even before any tricks.

> 그리고 작다. 파라미터 430만 개, ConvNeXt-Tiny는 2,860만 개. 계산할 게 적으니 아무 기술을 안 써도 빠르다.

## What I took away

- **Test every engine on a real image.** A broken FP16 engine doesn’t crash. It just quietly returns nothing.
- **Precision is a property of the model, not just a build flag.** The same `--fp16` was free for two models and fatal for the third.
- **Sometimes changing the model beats fighting the compiler.** I spent days trying to save ConvNeXt. A smaller backbone fixed it in one weekend of retraining.

> - 엔진은 전부 실제 이미지로 테스트하자. 망가진 FP16 엔진은 죽지 않는다. 그냥 조용히 아무것도 안 돌려준다.
> - 정밀도는 빌드 옵션만의 문제가 아니라 모델의 성질이다. 같은 `--fp16`이 두 모델에겐 공짜였고, 세 번째 모델에겐 치명적이었다.
> - 컴파일러와 싸우는 것보다 모델을 바꾸는 게 나을 때가 있다. ConvNeXt를 살리려고 며칠을 썼다. 더 작은 백본은 주말 재학습 한 번으로 문제를 해결했다.

## Next up

Part 5 goes back one week, to the day we first wrapped our models in ROS 2. The textbook move: split the models into separate nodes, run them in parallel, go faster. We did exactly that, and segmentation went from 50 ms to 3,000 ms.

> 5편은 일주일 전으로 돌아간다. 모델을 처음 ROS 2로 감쌌던 날이다. 교과서대로 했다. 모델을 노드별로 나누고, 병렬로 돌리고, 더 빨라지기. 정확히 그렇게 했더니, 세그멘테이션이 50ms에서 3,000ms가 됐다.

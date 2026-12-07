---
title: "ROS ROYCE Retrospective #3: Same Model, Different Machine"
date: 2026-12-07 09:00:00 +0900
description: "Our models ran at 15 FPS on Colab. On the Jetson, they wouldn’t even load. What an engine file really is, and how we rebuilt the Jetson’s world on Colab to get past it."
tags: [retrospective, tensorrt, onnx, jetson]
series: ROS ROYCE Retrospective
series_part: 3
category: projects
---

## This part was mine

Parts 1 and 2 were mostly my team’s story. This one is mine. Moving the models from Colab to the Jetson was the job I took on with a teammate when I joined. It was also the part of the project where I learned the most, mostly by failing.

> 1, 2편은 대부분 팀의 이야기였다. 이번 편은 내 이야기다. 모델을 Colab에서 Jetson으로 옮기는 일은 내가 합류하면서 팀원 한 명과 같이 맡은 일이었다. 프로젝트에서 가장 많이 배운 부분이기도 하다. 주로 실패하면서.

## It worked. On Colab.

By mid-February, everything ran on Colab. Detector, lane model, depth model, all converted to TensorRT engines, all feeding the control logic. About 15 FPS. The plan for the Jetson felt like a formality: copy the engine files over and press run.

> 2월 중순쯤엔 전부 Colab에서 돌았다. 탐지 모델, 차선 모델, 깊이 모델 전부 TensorRT 엔진으로 바꿔서 제어 로직에 물렸다. 약 15 FPS. Jetson으로 옮기는 건 형식적인 절차 같았다. 엔진 파일을 복사하고 실행만 누르면 되니까.

```text
Expected: copy the .engine files to the Jetson, run, done
Got:      the Jetson refused to load them
```

> 기대: .engine 파일을 Jetson에 복사하고 실행하면 끝. 현실: Jetson이 엔진을 열지조차 않았다.

## Why can’t you just copy an engine?

Because an engine isn’t really “the model.” It’s the model compiled for one specific machine.

> 엔진은 사실 “모델”이 아니기 때문이다. 특정 기계 하나를 위해 컴파일된 모델이다.

When TensorRT builds an engine, it tests different ways to run each layer on the GPU in front of it and keeps the fastest ones. The result is tied to that GPU and that TensorRT version. Our Colab had TensorRT 10.15. The Jetson had TensorRT 8.4. Different version, different GPU. The engine was useless there.

> TensorRT는 엔진을 만들 때, 지금 눈앞의 GPU에서 각 레이어를 돌리는 여러 방법을 시험해 보고 가장 빠른 것만 남긴다. 그래서 결과물은 그 GPU와 그 TensorRT 버전에 묶인다. Colab은 TensorRT 10.15, Jetson은 8.4였다. 버전도 GPU도 달랐다. 그 엔진은 Jetson에서 쓸모가 없었다.

<details class="note">
<summary>In plain words: model, ONNX, engine. What’s the difference?</summary>
<p>Think of a recipe. The <strong>.pt</strong> file is the recipe in the chef’s own notes (PyTorch). <strong>ONNX</strong> is the same recipe written in a standard format any kitchen can read. A TensorRT <strong>engine</strong> is a meal-prep plan made for one specific kitchen: which pan, which burner, in what order. Hand that plan to a different kitchen and it falls apart. You hand over the ONNX recipe, and let each kitchen make its own plan.</p>
<p class="note-ko">요리법으로 생각하면 쉽다. .pt 파일은 요리사 본인 노트에 적힌 요리법(PyTorch)이다. ONNX는 같은 요리법을 어느 주방이든 읽을 수 있는 표준 양식으로 옮겨 적은 것이다. TensorRT 엔진은 특정 주방 하나를 위한 조리 계획이다. 어느 팬, 어느 화구, 어떤 순서. 그 계획을 다른 주방에 주면 엉망이 된다. 넘겨야 하는 건 ONNX 요리법이고, 조리 계획은 주방마다 직접 짜게 해야 한다.</p>
</details>

So the rule became: send ONNX to the Jetson, and build the engine on the Jetson itself.

> 그래서 규칙이 생겼다. Jetson에는 ONNX를 보내고, 엔진은 Jetson에서 직접 만든다.

## Then the Jetson couldn’t read the ONNX either

That should have been the fix. It wasn’t. TensorRT 8.4 on the Jetson only understands ONNX files written the “old” way, and ours were exported with the newest libraries on Colab. I hit four walls, one after another:

1. **The detector used an operation TensorRT 8.4 didn’t know: `Mod`.** YOLO26 picks its final 300 boxes inside the model, and that part likely uses a remainder operation. Old TensorRT simply couldn’t parse it.
2. **The lane model’s `Reshape` and `Permute` layers broke the build.** With an old ONNX opset (version 11), TensorRT stopped during graph optimization.
3. **A dependency deadlock.** Exporting YOLO26’s newer blocks (`C3k2`) needed new libraries. The Jetson’s TensorRT needed old ones. I couldn’t have both in one environment.
4. **The tools wouldn’t even install.** onnx-simplifier failed to install on my local PC, because it needed a Rust compiler I didn’t have and my libraries were too old. Converting on the Jetson itself was painfully slow on its small CPU.

> 그걸로 해결될 줄 알았다. 아니었다. Jetson의 TensorRT 8.4는 “옛날 방식”으로 쓰인 ONNX만 이해하는데, 우리 파일은 Colab에서 최신 라이브러리로 변환한 것이었다. 벽 네 개를 연달아 만났다.
>
> 1. 탐지 모델이 TensorRT 8.4가 모르는 연산 `Mod`를 썼다. YOLO26은 최종 박스 300개를 모델 안에서 고르는데, 그 부분이 나머지 연산을 쓰는 것으로 보인다. 옛날 TensorRT는 그걸 아예 읽지 못했다.
> 2. 차선 모델의 `Reshape`, `Permute` 레이어가 빌드를 깨뜨렸다. 옛날 ONNX opset(11)으로는 TensorRT가 그래프 최적화 단계에서 멈췄다.
> 3. 의존성 교착. YOLO26의 새 블록(`C3k2`)을 변환하려면 새 라이브러리가 필요했다. Jetson의 TensorRT는 옛 라이브러리가 필요했다. 한 환경에 둘 다 둘 수 없었다.
> 4. 도구가 설치조차 안 됐다. 내 PC에서는 onnx-simplifier가 Rust 컴파일러가 없고 라이브러리가 낡아서 설치가 실패했다. Jetson에서 직접 변환하자니 작은 CPU로는 너무 느렸다.

<details class="note">
<summary>In plain words: what is an “opset”?</summary>
<p>ONNX is like a language, and the <strong>opset</strong> is the version of its dictionary. Each new opset adds words (operations) or changes what old words mean. Export with a dictionary that’s too new, and an old reader like TensorRT 8.4 sees words it doesn’t know. Too old, and you can’t express what the model needs. We landed on opset 13 for most models.</p>
<p class="note-ko">ONNX를 하나의 언어라고 보면, opset은 그 언어 사전의 판 번호다. 새 opset이 나올 때마다 단어(연산)가 추가되거나 옛 단어의 뜻이 바뀐다. 너무 새 사전으로 쓰면 TensorRT 8.4 같은 옛날 독자는 모르는 단어를 만난다. 너무 옛날 사전이면 모델에 필요한 걸 표현할 수가 없다. 우리는 대부분의 모델에서 opset 13에 정착했다.</p>
</details>

## The fix: rebuild the Jetson’s world on Colab

The deadlock was the real problem. One environment couldn’t be both new enough to read YOLO26 and old enough for TensorRT 8.4.

> 진짜 문제는 교착이었다. 환경 하나가 YOLO26을 읽을 만큼 새로우면서 동시에 TensorRT 8.4에 맞을 만큼 옛날일 수는 없었다.

So I split it in two. Training stayed in the normal Colab environment, with new libraries. For exporting, I built a second environment on Colab with Miniconda and uv: Python 3.8, PyTorch 2.1.2, ONNX 1.12.0, onnx-simplifier 0.4.10. Old on purpose, matched to what the Jetson’s TensorRT can read. Colab has the strong CPU and fast installs. The Jetson only has to do one thing: build the engine.

> 그래서 둘로 나눴다. 학습은 평소의 Colab 환경에서 새 라이브러리로 그대로 했다. 변환용으로는 Colab에 Miniconda와 uv로 두 번째 환경을 만들었다. Python 3.8, PyTorch 2.1.2, ONNX 1.12.0, onnx-simplifier 0.4.10. 일부러 옛날 버전으로, Jetson의 TensorRT가 읽을 수 있는 것에 맞췄다. 좋은 CPU와 빠른 설치는 Colab이 맡고, Jetson은 딱 한 가지만 한다. 엔진 만들기.

<figure class="diagram">
<img src="/assets/img/posts/same-model-different-machine/two-track.svg" alt="Train on new libraries, export with a Xavier-matched environment, build the engine on the Xavier">
<figcaption><strong>Two environments on Colab, one job on the Jetson.</strong> The engine built on Colab never makes the trip.</figcaption>
</figure>

Then each model got its own fix:

- **Detector:** get rid of `Mod`. One way was to let onnx-simplifier fold it into fixed numbers. The other was to rewrite it using operations old TensorRT does know. The file we finally shipped is the rewritten one, `Detection13_safe_mod.onnx`.
- **Lane model:** opset 13 so TensorRT can handle its `Reshape` layers, plus constant folding. For the ConvNeXt version, too much simplification broke it, so we skipped that step there.

> 그다음 모델마다 따로 고쳤다.
>
> - 탐지 모델: `Mod` 없애기. 한 가지 방법은 onnx-simplifier가 고정된 숫자로 접어 버리게 하는 것. 다른 방법은 옛 TensorRT도 아는 연산으로 풀어 쓰는 것. 최종으로 쓴 파일은 풀어 쓴 버전인 `Detection13_safe_mod.onnx`다.
> - 차선 모델: TensorRT가 `Reshape`를 처리할 수 있게 opset 13, 그리고 상수 접기. ConvNeXt 버전은 과하게 단순화하면 깨져서 그 단계는 뺐다.

<details class="note">
<summary>In plain words: how do you “rewrite” a Mod?</summary>
<p>Mod is the remainder after division. 17 mod 5 = 2, because 17 = 3 × 5 + 2. You can get the same answer with plain arithmetic: divide and round down (17 ÷ 5 → 3), multiply back (3 × 5 = 15), subtract (17 − 15 = 2).</p>
<p>So <code>a mod b</code> becomes <code>a − floor(a ÷ b) × b</code>. Old TensorRT knows divide, floor, multiply and subtract. Same answer, words it understands.</p>
<p class="note-ko">Mod는 나눗셈의 나머지다. 17 mod 5 = 2. 17 = 3 × 5 + 2이니까. 같은 답을 평범한 사칙연산으로도 낼 수 있다. 나누고 내림하고(17 ÷ 5 → 3), 다시 곱하고(3 × 5 = 15), 빼면(17 − 15 = 2) 된다.</p>
<p class="note-ko">그래서 <code>a mod b</code>는 <code>a − floor(a ÷ b) × b</code>가 된다. 옛 TensorRT도 나누기, 내림, 곱하기, 빼기는 안다. 답은 같고, 쓰는 단어만 TensorRT가 아는 말로 바꾼 것이다.</p>
</details>

On February 19, the Jetson finally built all the engines. The detector engine took a 960 × 960 image and returned 300 boxes in about 50 ms. Then I tested each engine on its own: detector fine, depth fine, lane model wrong. Hold that thought.

The exact commands and versions are in my [Dev Setup post for this project](/2026/12/06/dev-setup-ros-royce-jetson/).

> 2월 19일, Jetson이 마침내 엔진을 전부 빌드했다. 탐지 엔진은 960 × 960 이미지를 받아 약 50ms 만에 박스 300개를 돌려줬다. 그다음 엔진을 하나씩 따로 테스트했다. 탐지 정상, 깊이 정상, 차선 모델은 이상. 이건 잠깐 기억해 두자. 정확한 명령어와 버전은 이 프로젝트의 [Dev Setup 글](/2026/12/06/dev-setup-ros-royce-jetson/)에 정리해 두었다.

## It ran. The steering said 0.

Running isn’t the same as working. The same control code that steered fine on Colab printed `steer 0` on the Jetson, every frame. The state looked wrong too.

> 돌아간다고 제대로 되는 건 아니다. Colab에서 멀쩡히 조향하던 같은 제어 코드가 Jetson에서는 매 프레임 `steer 0`을 찍었다. 상태 판단도 이상했다.

One cause was a quiet mismatch. On Colab, the lane model gave raw scores, and our code turned them into probabilities with a sigmoid. The Jetson engine’s output already looked like probabilities. So the code applied the sigmoid a second time.

> 원인 하나는 조용한 불일치였다. Colab에서 차선 모델은 날 점수(logit)를 내보냈고, 우리 코드가 sigmoid로 확률로 바꿨다. 그런데 Jetson 엔진의 출력은 이미 확률처럼 보였다. 그래서 코드가 sigmoid를 한 번 더 씌웠다.

Here’s what that does. A sigmoid squeezes any number into 0 to 1, and anything 0 or above comes out at 0.5 or more. Feed it numbers that are already between 0 and 1, and everything lands between 0.5 and 0.73. Our lane threshold was 0.5. So almost every pixel counted as “lane.” A lane that covers the whole screen has its center right in the middle. Center in the middle means: steer 0.

> 이게 무슨 일을 하냐면. sigmoid는 어떤 숫자든 0~1 사이로 눌러 주는데, 0 이상인 숫자는 0.5 이상이 된다. 이미 0~1 사이인 숫자를 넣으면 전부 0.5~0.73 사이로 떨어진다. 우리 차선 기준값은 0.5였다. 그래서 거의 모든 픽셀이 “차선”이 됐다. 화면 전체가 차선이면 그 중심은 화면 정가운데다. 중심이 가운데라는 건, 조향 0이라는 뜻이다.

The fix checks the output’s range first. If the values are already between 0 and 1, skip the sigmoid. That check is still in the final C++ node.

> 해결책은 출력의 범위를 먼저 확인하는 것이다. 값이 이미 0~1 사이면 sigmoid를 건너뛴다. 이 확인은 최종 C++ 노드에도 그대로 남아 있다.

There was one more bug hiding behind it, and this one wasn’t the machine’s fault. When the state logic kept acting strange, we went through it frame by frame on video. Depth Anything’s output gets bigger as things get closer. Our code assumed the opposite. Big number, “far away,” keep driving. Flipping that comparison fixed the state.

> 그 뒤에 버그가 하나 더 숨어 있었다. 이건 기계 탓이 아니었다. 상태 판단이 계속 이상해서 영상으로 한 프레임씩 따라가 봤다. Depth Anything의 출력은 물체가 가까울수록 커진다. 우리 코드는 반대로 가정했다. 숫자가 크면 “멀다”, 계속 가라. 그 비교를 뒤집자 상태가 바로잡혔다.

## Was it worth it?

Here’s the same model three ways, on the same Jetson:

<figure class="diagram">
<img src="/assets/img/posts/same-model-different-machine/onnx-vs-engine.svg" alt="Time per frame on the Xavier: ONNX on CPU, ONNX on GPU, and TensorRT engine">
<figcaption><strong>Time per frame on the Jetson Xavier NX, in ms.</strong> Lower is better.</figcaption>
</figure>

> 같은 Jetson에서 같은 모델을 세 가지 방식으로 돌린 결과. 프레임당 시간(ms), 낮을수록 좋다.

Running ONNX on the GPU was already much faster than the CPU. But the engine was another 2.5 to 4 times faster on top of that. The detector went from 220 ms to 54 ms. That’s the difference between a car that reacts four times a second and one that reacts almost twenty times.

> GPU에서 ONNX를 돌리는 것만으로도 CPU보다 훨씬 빨랐다. 그런데 엔진은 거기서 또 2.5~4배 빨랐다. 탐지 모델은 220ms에서 54ms가 됐다. 1초에 네 번 반응하는 차와, 거의 스무 번 반응하는 차의 차이다.

## What I took away

- **An engine is a compiled file, not a model.** Ship the ONNX. Build the engine where it will run.
- **Match the export environment to the oldest machine in the chain.** The newest library isn’t the best one if the device can’t read what it writes.
- **After moving a model, check its outputs, not just that it runs.** Our engine loaded fine and gave us `steer 0` with total confidence.

> - 엔진은 모델이 아니라 컴파일된 파일이다. ONNX를 보내고, 엔진은 돌릴 곳에서 만든다.
> - 변환 환경은 사슬에서 가장 옛날 기계에 맞춘다. 기기가 못 읽는 걸 써 내는 라이브러리라면, 최신이 최선이 아니다.
> - 모델을 옮긴 뒤에는 돌아가는지만 보지 말고 출력을 확인한다. 우리 엔진은 멀쩡히 열렸고, 아주 당당하게 `steer 0`을 내놓았다.

## Next up

Remember how the detector and depth engines worked, and only the lane model was broken? That one wasn’t a version problem. It was FP16, the setting that makes engines fast, quietly erasing every lane on the road. That’s Part 4.

> 탐지와 깊이 엔진은 멀쩡하고 차선 모델만 망가졌던 거, 기억나는가? 그건 버전 문제가 아니었다. 엔진을 빠르게 만드는 설정인 FP16이, 도로 위의 차선을 조용히 전부 지우고 있었다. 4편 이야기다.

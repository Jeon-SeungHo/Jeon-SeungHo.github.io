---
title: "ROS ROYCE Retrospective #2: One Detector, Three Datasets"
date: 2026-12-06 10:00:00 +0900
description: "The car had to see five kinds of things. No dataset had all five. So we let bigger models label the data for us, and found out why stop lines are hard."
tags: [retrospective, yolo, pseudo-labeling, dataset]
series: ROS ROYCE Retrospective
series_part: 2
category: projects
---

## First, a confession

I didn’t train this detector. By the time I joined the logic team, my teammates had already done most of what you’ll read here.

> 먼저 고백부터. 이 탐지기는 내가 학습시키지 않았다. 내가 로직 팀에 합류했을 때, 이 글에 나오는 일의 대부분은 팀원들이 이미 해 둔 상태였다.

But I was the one who had to put it on the Jetson. And you can’t deploy something you don’t understand. When it misses a stop line, you need to know if it’s the model, the data, or your own code. So this post walks through what my team built, in the order I had to learn it.

> 하지만 그걸 Jetson에 올리는 건 내 일이었다. 이해 못 한 걸 배포할 수는 없다. 정지선을 놓쳤을 때, 그게 모델 문제인지, 데이터 문제인지, 내 코드 문제인지 알아야 한다. 그래서 이 글은 팀이 만든 것을, 내가 배워야 했던 순서대로 따라가 본다.

## What did the car need to see?

Five kinds of things: traffic lights and their colors, cars, pedestrians, stop lines, and crosswalks. Every rule from Part 1 depends on them. STOP when a pedestrian is close. SLOW when the light is red and the stop line is still far.

> 차가 봐야 하는 건 다섯 가지였다. 신호등과 그 색, 차, 보행자, 정지선, 횡단보도. 1편의 규칙은 전부 여기에 기대고 있다. 보행자가 가까우면 STOP. 빨간불인데 정지선이 아직 멀면 SLOW.

The obvious plan was one model per job. A detector for lights, another for cars and people, a segmentation model for road markings. But every extra model costs time on every frame. On a Jetson, time was the one thing we didn’t have.

> 뻔한 계획은 일마다 모델 하나씩이었다. 신호등 탐지기, 차·보행자 탐지기, 도로 표시용 세그멘테이션 모델. 그런데 모델이 하나 늘 때마다 매 프레임 시간이 더 든다. Jetson 위에서 우리한테 가장 없는 게 시간이었다.

There was a second reason. Our distance logic worked on boxes: take a box, read how far it is. If stop lines came out of a segmentation model as pixels, they would need their own separate logic. If they came out as boxes, the same code handles everything.

> 이유가 하나 더 있었다. 우리 거리 로직은 박스 단위로 돌았다. 박스 하나를 잡고, 그게 얼마나 먼지 읽는다. 정지선이 세그멘테이션 모델에서 픽셀로 나오면 정지선만을 위한 로직을 따로 짜야 한다. 박스로 나오면 같은 코드가 전부 처리한다.

So the plan became: one detector, all five things, all as boxes.

> 그래서 계획은 이렇게 됐다. 탐지기 하나로, 다섯 가지 전부를, 전부 박스로.

## The catch: no dataset had all five

```text
Expected: one dataset with lights, cars, people, stop lines and crosswalks
Got:      three sources, each knowing only part of the picture
```

> 기대: 신호등, 차, 사람, 정지선, 횡단보도가 다 있는 데이터셋 하나. 현실: 각자 일부만 아는 출처 세 개.

- **Traffic lights** came from an AI Hub dataset of Korean roads. Great light labels, eight classes, down to the arrows. But no cars and no people. The full set was 280 GB, so we used about a tenth of it: 10,000 frames.
- **Cars and people** are what COCO-trained models are famous for. So for those we didn’t need a dataset. We needed a model.
- **Stop lines and crosswalks** came from another AI Hub dataset. But it was made for segmentation, so stop lines were drawn as lines, not boxes.

> - 신호등은 한국 도로를 찍은 AI Hub 데이터셋에서 가져왔다. 신호등 라벨은 훌륭했다. 화살표까지 8개 클래스. 그런데 차도 사람도 없었다. 전체가 280GB라서 약 10분의 1인 1만 프레임만 썼다.
> - 차와 사람은 COCO로 학습된 모델들의 주특기다. 그래서 이건 데이터셋이 아니라 모델이 필요했다.
> - 정지선과 횡단보도는 다른 AI Hub 데이터셋에서 가져왔다. 그런데 세그멘테이션용이라, 정지선이 박스가 아니라 선으로 그려져 있었다.

## Why not just throw them all together?

That sounds like the easy fix. Turns out it breaks, and it breaks quietly.

> 그게 제일 쉬운 해결책처럼 보인다. 그런데 알고 보면 망가진다. 그것도 조용히.

Picture a traffic light image with a car in it. The car has no label, because that dataset only cared about lights. Train on it, and the model learns: “that car-shaped thing is background.” Every unlabeled car, person, or stop line becomes a lesson in what to ignore. The model gets punished for being right.

> 신호등 이미지에 차가 찍혀 있다고 해 보자. 그 데이터셋은 신호등만 신경 썼으니 차에는 라벨이 없다. 이걸로 학습하면 모델은 “차처럼 생긴 저건 배경이구나”를 배운다. 라벨 없는 차, 사람, 정지선 하나하나가 “이건 무시해라”는 수업이 된다. 모델이 맞혔는데 벌을 받는 셈이다.

This has a name: the sparse label problem. Each image is only labeled for its own classes.

> 이 문제에는 이름이 있다. sparse label 문제. 이미지마다 자기 클래스에만 라벨이 있는 상태다.

## So we let bigger models do the labeling

The fix: give every image every label. Nobody was going to draw boxes on 10,000 frames by hand. So my team used pseudo-labeling. A big, slow, accurate model labels the images, and a small, fast model learns from those labels.

> 해결책은 모든 이미지에 모든 라벨을 달아 주는 것이다. 1만 프레임에 손으로 박스를 그릴 사람은 없었다. 그래서 팀은 pseudo-labeling을 썼다. 크고 느리지만 정확한 모델이 이미지에 라벨을 달고, 작고 빠른 모델이 그 라벨로 배운다.

It happened in two rounds:

1. **Round 1: cars and people.** A YOLO26x model pretrained on COCO ran over the traffic light images. Pedestrians stayed pedestrians. Car, bus, truck, motorcycle, and bicycle all became one class: “car.”
2. **Round 2: stop lines and crosswalks.** No ready-made model knew Korean stop lines, so the team trained one. Another YOLO26x, on the stop-line dataset, with its lines converted into boxes. Then it labeled the traffic light images too, keeping only guesses it was at least 40% sure about.

> 두 번에 걸쳐 진행됐다.
>
> 1. 1라운드, 차와 사람. COCO로 사전학습된 YOLO26x 모델을 신호등 이미지 전체에 돌렸다. 보행자는 그대로 보행자. 승용차, 버스, 트럭, 오토바이, 자전거는 전부 “car” 한 클래스로 합쳤다.
> 2. 2라운드, 정지선과 횡단보도. 한국 정지선을 아는 기성 모델은 없어서 팀이 직접 만들었다. 정지선 데이터셋의 선을 박스로 바꿔서 또 하나의 YOLO26x를 학습시켰다. 그리고 그 모델로 신호등 이미지에도 라벨을 달았다. 40% 이상 확신하는 예측만 남겼다.

<figure class="diagram">
<img src="/assets/img/posts/one-detector-three-datasets/labeling-pipeline.svg" alt="Two teacher models label the traffic light images, and a small student model learns from the merged dataset">
<figcaption><strong>Two teachers, one student.</strong> The big models label the data once. The small model learns from it and runs on every frame.</figcaption>
</figure>

The result: one dataset, 12 classes, every image labeled for everything. The eight light classes from the original data, plus pedestrian, car, stop line, and crosswalk.

> 결과는 데이터셋 하나, 클래스 12개, 모든 이미지에 모든 라벨. 원본 데이터의 신호등 클래스 8개에 보행자, 차, 정지선, 횡단보도가 더해졌다.

<details class="note">
<summary>In plain words: why a huge teacher and a small student?</summary>
<p>The teachers only run once, offline, on the training images. If one takes 80 ms per image, nobody cares. The student runs on every single frame on the Jetson. So the teachers use the biggest YOLO26 size (x) for accuracy, and the student uses a small one (s) for speed.</p>
<p>The catch: a student can only be as good as its labels. A bad teacher makes a bad student.</p>
<p class="note-ko">선생 모델은 학습용 이미지에 딱 한 번, 오프라인으로만 돈다. 한 장에 80ms가 걸려도 아무도 신경 안 쓴다. 학생 모델은 Jetson에서 매 프레임 돈다. 그래서 선생은 정확도를 위해 가장 큰 YOLO26(x)을, 학생은 속도를 위해 작은 것(s)을 쓴다.</p>
<p class="note-ko">함정은 이거다. 학생은 라벨 이상으로 좋아질 수 없다. 나쁜 선생은 나쁜 학생을 만든다.</p>
</details>

## Why were stop lines so hard?

Then the stop-line teacher came back with this:

```text
Expected: stop lines found as easily as crosswalks
Got:      crosswalk mAP50 0.97, stop line 0.68
```

> 그런데 정지선 선생 모델의 결과가 이랬다. 기대: 정지선도 횡단보도만큼 잘 찾는다. 현실: 횡단보도 mAP50 0.97, 정지선 0.68.

Crosswalks were fine. Stop lines were not. Even after moving to bigger input images, the model still missed about 40% of real stop lines.

> 횡단보도는 괜찮았다. 정지선이 문제였다. 입력 이미지를 키운 뒤에도 실제 정지선의 약 40%를 놓쳤다.

<details class="note">
<summary>In plain words: what are recall and mAP50?</summary>
<p><strong>Recall</strong> is the simple one. Recall 0.6 means: out of every 100 real stop lines, the model found 60.</p>
<p><strong>mAP50</strong> is the usual report card for detectors. A guess counts as correct if its box overlaps the real box by at least half (that’s the “50”). The score then rewards finding everything without making things up. It goes from 0 to 1, higher is better.</p>
<p class="note-ko">Recall이 쉬운 쪽이다. Recall 0.6은 실제 정지선 100개 중 60개를 찾았다는 뜻이다.</p>
<p class="note-ko">mAP50은 탐지 모델의 기본 성적표다. 예측 박스가 정답 박스와 절반 이상 겹치면 맞힌 것으로 친다(그게 “50”). 그다음 빠짐없이 찾으면서도 없는 걸 지어내지 않았는지를 점수로 매긴다. 0부터 1까지, 높을수록 좋다.</p>
</details>

The team found three reasons:

1. **The boxes were paper thin.** A stop line is a line. Turn a line into its tightest box and you get a box only a few pixels tall. The model barely has anything to learn from, and being off by one pixel is a big miss.
2. **Hidden lines were still labeled.** The original data marked stop lines even where a car covered them. So the model was taught to find stop lines where you can’t see any.
3. **Crosswalks outnumbered stop lines,** about 1.6 to 1.

> 팀이 찾은 원인은 세 가지였다.
>
> 1. 박스가 종이처럼 얇았다. 정지선은 선이다. 선을 감싸는 가장 작은 박스로 바꾸면 높이가 몇 픽셀밖에 안 된다. 모델이 배울 게 거의 없고, 1픽셀만 어긋나도 크게 틀린 게 된다.
> 2. 가려진 선에도 라벨이 있었다. 원본 데이터는 차에 가려진 곳에도 정지선을 표시해 두었다. 그래서 모델은 보이지도 않는 곳에서 정지선을 찾도록 배웠다.
> 3. 횡단보도가 정지선보다 약 1.6배 많았다.

The fix for the first one was almost embarrassingly simple. When converting a line into a box, add padding. Give the box some room above and below.

> 첫 번째 원인의 해결책은 민망할 만큼 단순했다. 선을 박스로 바꿀 때 여백을 준다. 박스 위아래로 공간을 주는 것이다.

<figure class="diagram">
<img src="/assets/img/posts/one-detector-three-datasets/padding.svg" alt="A stop line box before and after padding">
<figcaption><strong>Same line, same image.</strong> Only the label changed.</figcaption>
</figure>

Padding, plus a few loss weight tweaks and copy-paste augmentation, took stop line mAP50 from 0.76 to 0.89. Then the team kept training the same model for 50 more epochs on about 1.5 times more data. It reached 0.93.

> 패딩에 손실 가중치 몇 가지 조정과 copy-paste 증강을 더했더니, 정지선 mAP50이 0.76에서 0.89가 됐다. 그다음 같은 모델을 약 1.5배 늘린 데이터로 50 에포크 더 학습시켰다. 0.93이 됐다.

<figure class="diagram">
<img src="/assets/img/posts/one-detector-three-datasets/stopline-progress.svg" alt="Stop line mAP50 rose from 0.682 to 0.926">
<figcaption><strong>Stop line mAP50, step by step.</strong> The biggest jump came in the step where the labels changed.</figcaption>
</figure>

Recall went from about 0.6 to 0.85. Not perfect. But good enough to be a teacher.

> Recall은 약 0.6에서 0.85가 됐다. 완벽하진 않다. 하지만 선생 노릇을 하기엔 충분했다.

## The obvious stop lines it couldn’t see

There was one more weird thing. The model caught the hard stop lines, far away and half hidden, and missed the obvious ones right in front of the car. In a video, the stop line would vanish just as we got close. Exactly when it mattered most.

> 이상한 게 하나 더 있었다. 모델이 멀리 있거나 반쯤 가려진 어려운 정지선은 잡는데, 차 바로 앞의 뻔한 정지선은 놓쳤다. 영상에서는 가까워지는 순간 정지선이 사라졌다. 가장 중요한 순간에.

Turns out it was the data again. In the original dataset, the stop lines at the very bottom of the frame, the closest ones, were often not labeled at all. So one thing the model had learned was: stop lines don’t live down there.

> 알고 보니 또 데이터였다. 원본 데이터셋에서 화면 맨 아래, 가장 가까운 정지선에는 라벨이 아예 없는 경우가 많았다. 그래서 모델이 배운 것 중 하나가 이거였다. “정지선은 저 아래에는 없다.”

The team didn’t fully fix that in the model. They worked around it in the rules. When the model missed a stop line, it usually still caught the crosswalk next to it. So in the final code, a stop line and a crosswalk count as the same thing: a place to stop. If either one shows up near a red light, the rule fires.

> 이건 모델에서 완전히 고치지 못했다. 대신 규칙에서 우회했다. 모델이 정지선을 놓쳐도 옆의 횡단보도는 보통 잡았다. 그래서 최종 코드에서는 정지선과 횡단보도를 같은 것으로 본다. 멈춰야 할 곳. 빨간불 근처에 둘 중 하나만 보여도 규칙이 작동한다.

## Picking the student

With the merged data ready, the team trained the student at three sizes:

| Model | Input | Settings | mAP50 |
| --- | --- | --- | --- |
| YOLO26n | 960 px | default | 0.808 |
| YOLO26s | 960 px | default | 0.862 |
| **YOLO26s** | **960 px** | **tuned loss weights** | **0.890** |
| YOLO26m | 960 px | default | 0.906 |

> 표: 합친 데이터로 학생 모델을 세 가지 크기(n, s, m)로 학습시킨 결과. 굵게 표시한 튜닝한 YOLO26s(0.890)를 골랐다.

The medium model scored a little higher. But the gap was under 0.02, and medium is a bigger network that costs more time on every frame. On a cloud GPU that doesn’t matter. On a Jetson that’s already struggling at a few FPS, it does. So the team picked the tuned small model. That’s the one we later turned into a TensorRT engine.

> 중간(m) 모델 점수가 조금 더 높았다. 하지만 차이는 0.02도 안 됐고, m은 더 큰 네트워크라 매 프레임 시간이 더 든다. 클라우드 GPU에서는 상관없다. 이미 몇 FPS로 버티는 Jetson에서는 상관있다. 그래서 팀은 튜닝한 s 모델을 골랐다. 나중에 우리가 TensorRT 엔진으로 바꾼 게 바로 이 모델이다.

<details class="note">
<summary>In plain words: what did “tuned loss weights” change?</summary>
<p>While training, a detector is graded on a few kinds of mistakes, and each has a weight. <strong>box</strong>: is the box in the right place? <strong>cls</strong>: is the class right? <strong>dfl</strong>: are the box edges sharp?</p>
<p>The team turned cls up to 1.5, box down to 6.5, and dfl up to 2.5. In plain words: worry a bit less about the perfect box, more about the right name (red vs. yellow, car vs. pedestrian), and keep edges sharp for small things like traffic lights.</p>
<p class="note-ko">학습할 때 탐지 모델은 몇 가지 실수에 대해 채점을 받고, 실수마다 가중치가 있다. box는 박스 위치가 맞는지, cls는 클래스가 맞는지, dfl은 박스 경계가 정확한지.</p>
<p class="note-ko">팀은 cls를 1.5로 올리고, box를 6.5로 내리고, dfl을 2.5로 올렸다. 쉽게 말하면 이렇다. 완벽한 박스는 조금 덜 신경 쓰고, 이름을 맞히는 데(빨간불이냐 노란불이냐, 차냐 사람이냐) 더 신경 쓰고, 신호등처럼 작은 물체를 위해 경계는 정확하게.</p>
</details>

## What still wasn’t good enough

Even in the final model, stop lines stayed the weakest class, along with the green pedestrian signal. Red and yellow lights also got mixed up in early versions. The team tried turning color augmentation down so training wouldn’t shift red toward yellow. I don’t have a clean before-and-after number for that one, so I won’t pretend it’s solved.

> 최종 모델에서도 정지선은 가장 약한 클래스로 남았다. 초록 보행자 신호도 마찬가지였다. 초기 버전에서는 빨간불과 노란불도 헷갈렸다. 팀은 학습 중에 빨간색이 노란색 쪽으로 바뀌지 않도록 색상 증강을 줄여 보았다. 그 효과를 보여 줄 깔끔한 전후 수치는 없어서, 해결됐다고 말하지는 않겠다.

## What I took away

- **Labels are a design decision.** Turning stop lines into boxes made the whole system simpler. It also created our hardest detection problem.
- **Look at the data before tuning the model.** Two of the stop line problems, thin boxes and missing labels near the car, were in the data, not the model.
- **A big model can be a teacher, not a product.** Speed only matters for the model that runs on every frame.

> - 라벨은 설계 결정이다. 정지선을 박스로 바꾼 덕분에 시스템 전체가 단순해졌다. 동시에 가장 어려운 탐지 문제도 거기서 생겼다.
> - 모델을 튜닝하기 전에 데이터를 봐라. 정지선 문제 중 두 가지, 얇은 박스와 차 앞의 빠진 라벨은 모델이 아니라 데이터에 있었다.
> - 큰 모델은 제품이 아니라 선생이 될 수 있다. 속도가 중요한 건 매 프레임 도는 모델뿐이다.

## Next up

We had a good detector. Then we tried to run it on the Jetson, and the Jetson’s TensorRT couldn’t even read it. Part 3 is about why the same model needs a different build on a different machine.

> 쓸 만한 탐지기가 생겼다. 그런데 Jetson에서 돌리려 했더니, Jetson의 TensorRT가 모델을 읽지조차 못했다. 3편은 같은 모델이라도 기계가 다르면 왜 다르게 빌드해야 하는지에 대한 이야기다.

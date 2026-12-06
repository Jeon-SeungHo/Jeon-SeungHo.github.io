---
title: "Dev Setup: ROS ROYCE on a Jetson Xavier NX"
date: 2026-12-06 11:00:00 +0900
description: "Every version, command and pin we needed to run a TensorRT + ROS 2 C++ node on a Jetson Xavier NX. The page I wish I had on day one."
tags: [dev-setup, jetson, tensorrt, ros2, cpp]
category: dev-setup
---

## Why this page exists

Half of ROS ROYCE wasn’t models or logic. It was setup. Which Python? Which ONNX version? Why can’t `ros2` be found? Why does the motor pin say “Permission denied”?

> ROS ROYCE의 절반은 모델도 로직도 아니었다. 환경 세팅이었다. 파이썬은 몇 버전? ONNX는 몇 버전? 왜 `ros2` 명령어를 못 찾지? 왜 모터 핀이 “Permission denied”를 뱉지?

This is the page I wish I had on day one. Everything here comes from our team notes and the final code in our repo. Where something only worked one way on our board, I say so.

> 이건 첫날 있었으면 좋았을 페이지다. 여기 있는 건 전부 팀 노트와 저장소의 최종 코드에서 가져왔다. 우리 보드에서만 그렇게 됐던 부분은 그렇다고 적었다.

## The big picture: three machines, one model

The most important thing I learned: the model is trained, exported, and run in three different environments. They don’t share versions. Most of our setup pain came from forgetting that.

> 가장 중요하게 배운 것. 모델은 서로 다른 세 환경에서 학습되고, 변환되고, 실행된다. 이 셋은 버전이 같지 않다. 세팅 고생의 대부분은 이걸 잊어서 생겼다.

<figure class="diagram">
<img src="/assets/img/posts/dev-setup-ros-royce-jetson/toolchain.svg" alt="Train on Colab, export ONNX in a Xavier-matched environment, build the engine on the Xavier, run it in a ROS 2 node">
<figcaption><strong>The model’s trip.</strong> Each arrow is a file format change, and each box has its own versions.</figcaption>
</figure>

| | Colab (training) | Jetson Xavier NX (running) |
| --- | --- | --- |
| OS | Ubuntu 22.04 | Ubuntu 20.04 (JetPack 5.x, L4T R35) |
| Python | 3.12 | 3.8 |
| CUDA | 12.8 | 11.4 |
| TensorRT | 10.15 | 8.4.1.5 |
| ONNX | 1.20 | 1.12 |
| GPU | T4, 16 GB, ~8.1 TFLOPS | Volta, 8 GB shared with CPU, ~1.4 TFLOPS |

> 표: 학습용 Colab과 실행용 Xavier의 버전 비교. OS, 파이썬, CUDA, TensorRT, ONNX 버전이 전부 다르고, GPU 성능은 약 6배 차이가 난다.

Look at that TensorRT row. 10.15 vs 8.4. An engine built on one will not load on the other. That single row explains most of Part 3.

> TensorRT 줄을 보자. 10.15 대 8.4. 한쪽에서 만든 엔진은 다른 쪽에서 안 열린다. 이 한 줄이 3편 내용의 대부분을 설명한다.

<details class="note">
<summary>In plain words: what are JetPack and L4T?</summary>
<p><strong>JetPack</strong> is NVIDIA’s bundle for Jetson boards: the operating system plus CUDA, cuDNN, TensorRT and OpenCV, all in versions that match each other. <strong>L4T</strong> (Linux for Tegra) is the OS part of it. You don’t pick TensorRT separately on a Jetson. You pick a JetPack, and it decides for you.</p>
<p class="note-ko">JetPack은 Jetson 보드용 NVIDIA 묶음이다. 운영체제에 CUDA, cuDNN, TensorRT, OpenCV가 서로 맞는 버전으로 같이 들어 있다. L4T는 그중 운영체제 부분이다. Jetson에서는 TensorRT 버전을 따로 고르지 않는다. JetPack을 고르면 JetPack이 정해 준다.</p>
</details>

## Hardware and pins

| Part | What we used |
| --- | --- |
| Computer | NVIDIA Jetson Xavier NX, 8 GB (borrowed from the bootcamp) |
| Car | Motors and wheels from a 10,000-won RC car |
| Speed | DC motors through a motor driver, PWM at 1,000 Hz |
| Steering | Continuous-rotation servo, PWM at 50 Hz |
| Power | 45 W PD power bank → USB-C PD trigger fixed at 12 V → Xavier |

> 표: 하드웨어 구성. Xavier NX 8GB, 1만 원짜리 RC카의 모터와 바퀴, 모터 드라이버를 거친 DC 모터(PWM 1,000Hz), 연속 회전 서보(PWM 50Hz), 45W PD 보조배터리 → 12V로 고정한 PD 트리거 → Xavier.

The PD trigger was there for a reason. Wiring the battery straight in risked a short, so the trigger pins the voltage at 12 V. The plan for motor power was a separate supply through a buck converter, so the motors wouldn’t starve the Xavier mid-inference.

> PD 트리거에는 이유가 있었다. 배터리를 바로 연결하면 쇼트 위험이 있어서, 트리거로 전압을 12V에 고정했다. 모터 전원은 벅 컨버터로 따로 빼는 게 계획이었다. 추론 중에 모터가 Xavier의 전력을 뺏어 가지 않도록.

The pin map our C++ node expects:

| Job | Header pin (BOARD) | In the code |
| --- | --- | --- |
| Motor IN1 | 11 | GPIO `PR.04` |
| Motor IN2 | 12 | GPIO `PT.05` |
| Motor IN3 | 16 | GPIO `PY.04` |
| Motor IN4 | 15 | GPIO `PCC.04` |
| DC speed (PWM) | 33 | `/sys/class/pwm/pwmchip0`, channel 0 |
| Servo (PWM) | 32 | `/sys/class/pwm/pwmchip2`, channel 0 |

> 표: C++ 노드가 기대하는 핀 배치. 모터 방향 핀 4개는 Tegra 이름(PR.04 등)으로, 속도와 조향은 sysfs PWM 칩 두 개로 제어한다.

The PWM chip numbers can differ between boards. Check yours before trusting this table (step 5 shows how).

> PWM 칩 번호는 보드마다 다를 수 있다. 이 표를 믿기 전에 직접 확인하자(5단계에 방법이 있다).

## Step 1. Prepare the Xavier

Flash JetPack 5.x. That gives you Ubuntu 20.04, CUDA 11.4, TensorRT 8.4 and OpenCV 4.x in one go. Then turn up the power:

> JetPack 5.x를 설치한다. 그러면 Ubuntu 20.04, CUDA 11.4, TensorRT 8.4, OpenCV 4.x가 한 번에 깔린다. 그다음 성능을 올린다.

```bash
sudo nvpmodel -q          # show the current power mode
sudo nvpmodel -m <id>     # pick the highest mode your board lists
sudo jetson_clocks        # lock clocks at max
```

> 현재 전원 모드를 확인하고, 보드가 보여 주는 가장 높은 모드를 고른 뒤, 클럭을 최대로 고정한다.

Mode numbers differ between JetPack versions, so read the list on your own board instead of copying a number from the internet.

> 모드 번호는 JetPack 버전마다 다르다. 인터넷에서 번호를 베끼지 말고 자기 보드의 목록을 보고 고르자.

## Step 2. Python on the Xavier

We used Python only for testing engines before the C++ node existed. Three rules saved us:

1. **Never `pip install torch` on a Jetson.** It pulls a build that can’t use the Jetson GPU. Use NVIDIA’s Jetson wheel that matches your JetPack. For us, PyTorch 1.12.0 on JetPack 5.0 was the most stable.
2. **Don’t pip-install OpenCV either.** JetPack already ships one. A second copy causes version fights later (see the cv_bridge story in step 4).
3. **Make the venv see system packages,** so TensorRT’s Python bindings and JetPack’s OpenCV are visible inside it.

> 파이썬은 C++ 노드가 생기기 전에 엔진을 테스트하는 용도로만 썼다. 세 가지 규칙이 우리를 살렸다.
>
> 1. Jetson에서 절대 `pip install torch` 하지 말 것. Jetson GPU를 못 쓰는 빌드가 깔린다. JetPack 버전에 맞는 NVIDIA의 Jetson 전용 휠을 쓴다. 우리는 JetPack 5.0에 PyTorch 1.12.0이 가장 안정적이었다.
> 2. OpenCV도 pip로 깔지 말 것. JetPack에 이미 들어 있다. 하나 더 깔면 나중에 버전 싸움이 난다(4단계의 cv_bridge 이야기).
> 3. 가상환경이 시스템 패키지를 보게 할 것. 그래야 TensorRT 파이썬 바인딩과 JetPack의 OpenCV가 가상환경 안에서 보인다.

```bash
sudo apt install python3.8-venv
python3 -m venv --system-site-packages ~/rr_env
source ~/rr_env/bin/activate
pip install numpy==1.24.4
```

> 시스템 패키지를 볼 수 있는 가상환경을 만들고, numpy 1.24.4를 설치한다.

One gotcha: NumPy 1.24 removed `np.bool`. Older code that uses it crashes. Replace it with plain `bool`.

> 함정 하나. NumPy 1.24에서 `np.bool`이 사라졌다. 이걸 쓰는 옛날 코드는 죽는다. 그냥 `bool`로 바꾸면 된다.

## Step 3. Export ONNX in an environment that matches the Xavier

This is the trick that finally worked. Training happened on Colab with new libraries. But TensorRT 8.4 on the Xavier only understands ONNX files made the “old” way. So I set up a second Python 3.8 environment on Colab, with Miniconda and uv, pinned to versions the Xavier’s TensorRT can read:

| Package | Version |
| --- | --- |
| Python | 3.8 |
| PyTorch | 2.1.2 |
| ONNX | 1.12.0 |
| onnx-simplifier | 0.4.10 |

> 마침내 통한 방법이 이거다. 학습은 Colab에서 최신 라이브러리로 했다. 그런데 Xavier의 TensorRT 8.4는 “옛날 방식”으로 만든 ONNX만 이해한다. 그래서 Colab에 Miniconda와 uv로 파이썬 3.8 환경을 하나 더 만들고, Xavier의 TensorRT가 읽을 수 있는 버전으로 고정했다. (표: Python 3.8, PyTorch 2.1.2, ONNX 1.12.0, onnx-simplifier 0.4.10)

The rule of thumb we found: ONNX 1.12 to 1.13 is the safe range for the TensorRT 8.4 parser.

> 우리가 찾은 기준. TensorRT 8.4 파서에는 ONNX 1.12~1.13이 안전한 범위다.

Each model needed its own export settings:

- **Detector (YOLO26s).** TensorRT 8.4 can’t parse YOLO26’s `Mod` operation. We got rid of it two ways at different times: letting onnx-simplifier fold it into constants, and rewriting `Mod` as `a − (a // b) × b`. The file we shipped is the rewritten one, `Detection13_safe_mod.onnx`: opset 13.
- **Lane model (DeepLabV3+).** Opset 13, so TensorRT can parse its `Reshape` layers, plus constant folding. For the older ConvNeXt version, heavy simplification broke things, so we skipped it there. The final RegNetY file was simplified (`Seg_RegNetY_13_sim.onnx`).
- **Both:** fixed input shapes. Our C++ node refuses dynamic shapes.

> 모델마다 변환 설정이 달랐다.
>
> - 탐지기(YOLO26s): TensorRT 8.4는 YOLO26의 `Mod` 연산을 못 읽는다. 시기별로 두 가지 방법으로 없앴다. onnx-simplifier가 상수로 접게 하는 방법, 그리고 `Mod`를 `a − (a // b) × b`로 풀어 쓰는 방법. 최종으로 쓴 파일은 풀어 쓴 버전인 `Detection13_safe_mod.onnx`, opset 13이다.
> - 차선 모델(DeepLabV3+): TensorRT가 `Reshape` 레이어를 읽을 수 있게 opset 13, 그리고 상수 접기. 예전 ConvNeXt 버전은 과하게 단순화하면 깨져서 생략했다. 최종 RegNetY 파일은 단순화했다(`Seg_RegNetY_13_sim.onnx`).
> - 공통: 입력 크기 고정. 우리 C++ 노드는 동적 크기를 받지 않는다.

The export call for the lane model looks like this:

```python
dummy = torch.randn(1, 3, 544, 960)          # fixed shape: batch 1, 960x544
torch.onnx.export(
    model, dummy, "seg.onnx",
    opset_version=13,
    do_constant_folding=True,
    input_names=["input"], output_names=["output"],
)
```

> 차선 모델 변환 코드는 이런 모양이다. 입력 크기를 1×3×544×960으로 고정하고, opset 13과 상수 접기를 켠다.

## Step 4. Build the engines on the Xavier

Copy the `.onnx` files to the Xavier and build there. Always there. An engine is tied to the GPU and TensorRT version that built it.

> `.onnx` 파일을 Xavier로 옮기고 거기서 빌드한다. 반드시 거기서. 엔진은 자기를 만든 GPU와 TensorRT 버전에 묶여 있다.

```bash
/usr/src/tensorrt/bin/trtexec \
  --onnx=Seg_RegNetY_13_sim.onnx \
  --saveEngine=seg_regnety_fp16.engine \
  --fp16
```

> trtexec로 ONNX를 FP16 엔진으로 빌드한다. 탐지 모델도 같은 방식이다.

What came out, and what the node expects:

| Engine | Input | Output |
| --- | --- | --- |
| `OD.engine` | 1 × 3 × 960 × 960 | 1 × 300 × 6 (300 boxes × x1, y1, x2, y2, conf, class) |
| `seg_regnety_fp16.engine` | 1 × 3 × 544 × 960 | 1 × 1 × 544 × 960 (lane mask) |

> 표: 엔진 두 개의 입출력 크기. 탐지 엔진은 박스 300개를 [x1, y1, x2, y2, 확신도, 클래스]로 내보내고, 차선 엔진은 960×544 차선 마스크를 내보낸다.

Two things I only understood later:

- **FP16 can silently break a model.** Our ConvNeXt lane model built fine in FP16 and then found zero lanes. Always test an engine on a real image before trusting it. That’s Part 4.
- **`--useCudaGraph` doesn’t change the engine.** We once saw about 2 FPS more with it. But that flag only changes how trtexec runs its own benchmark. The saved engine file is the same, so that speedup never reached our node.

> 나중에야 이해한 두 가지.
>
> - FP16은 모델을 조용히 망가뜨릴 수 있다. ConvNeXt 차선 모델은 FP16으로 문제없이 빌드됐는데, 차선을 하나도 못 찾았다. 엔진은 믿기 전에 꼭 실제 이미지로 테스트하자. 4편 이야기다.
> - `--useCudaGraph`는 엔진을 바꾸지 않는다. 이 옵션으로 약 2 FPS가 오른 걸 본 적이 있다. 그런데 이건 trtexec가 자기 벤치마크를 돌리는 방식만 바꾼다. 저장된 엔진 파일은 같으니, 그 속도 향상은 우리 노드까지 오지 않았다.

## Step 5. ROS 2 Foxy and the C++ toolchain

JetPack 5 is Ubuntu 20.04, and the ROS 2 version for 20.04 is Foxy. Foxy is end-of-life now, but on this board it was the one that fit. Add the ROS 2 apt repository by following the official Foxy install guide, then install what our package needs:

> JetPack 5는 Ubuntu 20.04이고, 20.04에 맞는 ROS 2 버전은 Foxy다. Foxy는 이제 지원이 끝났지만, 이 보드에는 이게 맞았다. 공식 Foxy 설치 문서를 따라 ROS 2 apt 저장소를 등록한 다음, 우리 패키지에 필요한 것들을 설치한다.

```bash
sudo apt install python3-colcon-common-extensions \
  ros-foxy-rclcpp ros-foxy-std-msgs ros-foxy-sensor-msgs \
  ros-foxy-launch-ros ros-foxy-ros2launch \
  libopencv-dev
# TensorRT headers usually come with JetPack. If missing:
sudo apt install libnvinfer-dev libnvonnxparsers-dev
```

> 빌드 도구 colcon, ROS 2 기본 패키지들, OpenCV 개발 파일을 설치한다. TensorRT 헤더는 보통 JetPack에 들어 있고, 없을 때만 따로 설치한다.

Notice what’s missing: `cv_bridge`. It’s the usual way to turn an OpenCV image into a ROS message. But ROS’s cv_bridge is built against a different OpenCV than JetPack’s, and the two fought. So the node copies the image bytes into a `sensor_msgs/Image` by hand. No cv_bridge, no conflict.

> 빠진 게 있다. `cv_bridge`. OpenCV 이미지를 ROS 메시지로 바꾸는 보통의 방법이다. 그런데 ROS의 cv_bridge는 JetPack과 다른 OpenCV에 맞춰 빌드돼 있어서 둘이 충돌했다. 그래서 노드에서 이미지 바이트를 `sensor_msgs/Image`에 직접 복사한다. cv_bridge가 없으니 충돌도 없다.

Build the package:

```bash
cd ~/ros2_ws
source /opt/ros/foxy/setup.bash
colcon build --packages-select autonomous_rc \
  --cmake-args -DCMAKE_BUILD_TYPE=Release
source install/setup.bash
```

> ROS 2 환경을 불러오고, Release 모드로 우리 패키지만 빌드한 뒤, 빌드 결과를 불러온다.

To stop retyping the `source` lines in every new terminal, add them to `~/.bashrc`:

```bash
echo "source /opt/ros/foxy/setup.bash" >> ~/.bashrc
echo "source ~/ros2_ws/install/setup.bash" >> ~/.bashrc
```

> 새 터미널마다 `source`를 다시 치지 않도록 `~/.bashrc`에 등록한다.

<details class="note">
<summary>In plain words: what are colcon, ament and “source”?</summary>
<p><strong>colcon</strong> is the build tool for ROS 2 workspaces. It walks through every package and builds it. <strong>ament_cmake</strong> is the ROS flavor of CMake that our <code>CMakeLists.txt</code> uses.</p>
<p><strong>source</strong> loads a file of settings into the current terminal: paths, library locations, where ROS lives. If <code>ros2</code> is “not found,” the answer is almost always a missing <code>source</code>.</p>
<p class="note-ko">colcon은 ROS 2 작업 폴더용 빌드 도구다. 패키지를 하나씩 돌면서 빌드한다. ament_cmake는 우리 <code>CMakeLists.txt</code>가 쓰는 ROS용 CMake다.</p>
<p class="note-ko">source는 설정 파일을 지금 터미널에 불러오는 명령이다. 경로, 라이브러리 위치, ROS가 어디 있는지. <code>ros2</code>를 “찾을 수 없다”고 나오면 답은 거의 항상 빠진 <code>source</code>다.</p>
</details>

## Step 6. Pins and permissions

The node talks to the motors by writing to files under `/sys`. Three things must be true first.

> 노드는 `/sys` 아래 파일에 값을 써서 모터를 움직인다. 그 전에 세 가지가 준비돼 있어야 한다.

**1) The PWM pins must be switched to PWM mode.** Run this after every reboot (addresses are for the Xavier NX only):

```bash
sudo busybox devmem 0x2434040 w 1   # pin 32 → PWM (servo)
sudo busybox devmem 0x2434060 w 1   # pin 33 → PWM (DC motor)
```

> 1) PWM 핀을 PWM 모드로 바꿔야 한다. 재부팅할 때마다 실행한다(주소는 Xavier NX 전용이다).

**2) Check which PWM chip is which.** Don’t trust our table blindly:

```bash
sudo cat /sys/kernel/debug/pwm
ls /sys/class/pwm/        # we saw: pwmchip0  pwmchip2
```

> 2) 어느 PWM 칩이 어느 핀인지 확인한다. 우리 표를 그대로 믿지 말자.

**3) Let a normal user write to GPIO and PWM.** A udev rule makes it survive reboots:

```bash
sudo tee /etc/udev/rules.d/99-gpio-pwm.rules << 'EOF'
SUBSYSTEM=="gpio", KERNEL=="gpiochip*", ACTION=="add", \
    RUN+="/bin/chmod 0666 /sys/class/gpio/export /sys/class/gpio/unexport"
SUBSYSTEM=="gpio", KERNEL=="gpio*", ACTION=="add", \
    RUN+="/bin/chmod 0666 /sys/class/gpio/gpio%n/direction /sys/class/gpio/gpio%n/value"
SUBSYSTEM=="pwm", ACTION=="add", \
    RUN+="/bin/chmod -R 0666 /sys/class/pwm/"
EOF
sudo udevadm control --reload-rules
```

> 3) 일반 사용자가 GPIO와 PWM에 쓸 수 있게 한다. udev 규칙으로 등록하면 재부팅해도 유지된다.

One quirk of our code: on JetPack 5, the GPIO folders are named after Tegra pins, like `/sys/class/gpio/PR.04`. Our node expects those folders to already exist, for example after a Python Jetson.GPIO script has set up the pins. It doesn’t create them itself. If the node prints `not found. Run Python GPIO setup first`, that’s why.

> 우리 코드의 버릇 하나. JetPack 5에서는 GPIO 폴더 이름이 `/sys/class/gpio/PR.04`처럼 Tegra 핀 이름으로 붙는다. 우리 노드는 이 폴더가 이미 있다고 가정한다. 예를 들어 파이썬 Jetson.GPIO 스크립트가 핀을 한 번 준비해 둔 상태. 노드가 직접 만들지는 않는다. 노드가 `not found. Run Python GPIO setup first`를 출력하면 이게 이유다.

<details class="note">
<summary>In plain words: what is sysfs?</summary>
<p>Linux shows some hardware as plain files under <code>/sys</code>. Write <code>1</code> into a GPIO’s <code>value</code> file and the pin goes high. Write a number into a PWM’s <code>duty_cycle</code> file and the motor speed changes. No library in between, just file writes. That’s why permissions matter so much here.</p>
<p class="note-ko">리눅스는 일부 하드웨어를 <code>/sys</code> 아래의 평범한 파일로 보여 준다. GPIO의 <code>value</code> 파일에 <code>1</code>을 쓰면 핀이 켜진다. PWM의 <code>duty_cycle</code> 파일에 숫자를 쓰면 모터 속도가 바뀐다. 중간에 라이브러리 없이 파일 쓰기만으로. 그래서 여기서는 권한이 그렇게 중요하다.</p>
</details>

## Step 7. Run it and watch it

Put the engines, the input video and `classes.txt` in one folder, then launch:

```bash
ros2 launch autonomous_rc run_system.py \
  base_dir:=/home/user/Downloads \
  video:=starting.mp4
```

> 엔진, 입력 영상, `classes.txt`를 한 폴더에 넣고 실행한다.

The run manual I wrote for the node uses three terminals. One runs the node. One shows the decision. One shows the actual PWM value going to the motor:

```bash
ros2 topic echo /control_state                                  # STOP / SLOW / DRIVE
watch -n 0.1 cat /sys/class/pwm/pwmchip0/pwm0/duty_cycle        # what the motor really gets
```

> 내가 노드용으로 쓴 실행 매뉴얼은 터미널 세 개를 쓴다. 하나는 노드 실행, 하나는 판단 결과, 하나는 실제로 모터에 들어가는 PWM 값.

That last one is my favorite. If the state says SLOW but the duty cycle didn’t change, the bug is in the motor code, not the model.

> 마지막 게 제일 좋다. 상태는 SLOW인데 듀티 사이클이 안 바뀌었다면, 버그는 모델이 아니라 모터 코드에 있다.

## When things break

| Symptom | Cause | Fix |
| --- | --- | --- |
| `Unable to locate package ros-foxy-...` | ROS 2 apt repository not added | Add the repo and key from the official Foxy guide, then `sudo apt update` |
| `ros2: command not found` | Settings not loaded in this terminal | `source /opt/ros/foxy/setup.bash`, and add it to `~/.bashrc` |
| `undefined reference to ...` when linking | A `.cpp` file missing from `CMakeLists.txt` | List every source file in `add_executable` |
| Build acts weird after big changes | Old build files left over | Delete `build/ install/ log/` and build again |
| `Modification time in future` | Board clock behind the files’ timestamps | Set the correct date and time on the board, then rebuild |
| GPIO `Permission denied` | Normal user can’t write `/sys` | udev rule from step 6, or run with `sudo` |
| PWM does nothing | Pin not in PWM mode, or wrong chip | Rerun the `devmem` lines, check `/sys/kernel/debug/pwm` |
| Engine won’t load | Built on a different GPU or TensorRT version | Rebuild the engine on the Xavier itself |
| Steering turns the wrong way | Servo wired or mounted mirrored | Swap the direction sign in `ContinuousServo::pulse()` |
| OpenCV errors around images | cv_bridge vs JetPack OpenCV | Drop cv_bridge, convert `cv::Mat` to `sensor_msgs/Image` by hand |

> 표: 자주 만난 문제와 해결. ROS 패키지를 못 찾으면 저장소 등록, `ros2` 명령어가 없으면 `source`, 링크 에러는 CMakeLists에 소스 누락, 이상한 빌드는 클린 빌드, 미래 시각 에러는 보드 시계, 권한 에러는 udev 규칙, PWM 무반응은 핀 모드와 칩 번호, 엔진 로드 실패는 Xavier에서 다시 빌드, 조향 반대는 방향 부호, 이미지 관련 OpenCV 에러는 cv_bridge 제거.

## If I did it again

- **Write versions down on day one,** for every machine, in one table like the one at the top. Mismatched versions caused most of our setup pain.
- **Put the reboot steps in one script.** The `devmem` lines, the GPIO setup, the `source` lines. Ours were spread across READMEs and notes.

> - 첫날 버전을 적어 두자. 기계마다, 맨 위 같은 표 하나에. 세팅 고생의 대부분은 버전이 안 맞아서 생겼다.
> - 재부팅 후 할 일을 스크립트 하나로 묶자. `devmem` 줄, GPIO 준비, `source` 줄. 우리 건 README와 노트 여기저기에 흩어져 있었다.

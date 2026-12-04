(function () {
  var root = document.documentElement;
  function save(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

  // Light / dark switch
  var themeBtn = document.getElementById('theme-toggle');
  if (themeBtn) {
    themeBtn.addEventListener('click', function () {
      var cur = root.getAttribute('data-theme');
      if (!cur) cur = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
      var next = cur === 'dark' ? 'light' : 'dark';
      root.setAttribute('data-theme', next);
      save('theme', next);
    });
  }

  // Mark Korean translation blocks (any blockquote with Hangul)
  var hangul = /[가-힣]/;
  var quotes = document.querySelectorAll('.post-content blockquote');
  for (var i = 0; i < quotes.length; i++) {
    if (hangul.test(quotes[i].textContent)) quotes[i].classList.add('ko');
  }

  // Show / hide Korean
  var koBtn = document.getElementById('ko-toggle');
  if (koBtn) {
    if (!document.querySelector('.post-content blockquote.ko')) koBtn.style.display = 'none';
    koBtn.addEventListener('click', function () {
      var hidden = root.classList.toggle('hide-ko');
      save('hideKo', hidden ? '1' : '0');
    });
  }

  // Reading progress bar
  var bar = document.getElementById('progress-bar');
  if (bar) {
    var onScroll = function () {
      var h = document.documentElement.scrollHeight - window.innerHeight;
      bar.style.width = (h > 0 ? Math.min(100, window.scrollY / h * 100) : 0) + '%';
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }
})();

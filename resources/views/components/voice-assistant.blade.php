<link rel="stylesheet" href="{{ asset('css/ei-assistant.css') }}">
<aside id="voice-assistant" aria-label="EI, asisten suara" data-phase="idle"
    data-interpret="{{ route('voice.interpret') }}" data-preview="{{ route('voice.preview') }}" data-confirm="{{ route('voice.confirm') }}"
    data-cancel="{{ route('voice.cancel') }}" data-user="{{ auth()->id() }}"
    data-keuangan="{{ route('dashboard.finance') }}" data-kalender="{{ route('dashboard.smartcalendar') }}"
    data-tracker="{{ route('dashboard.tracker') }}" data-dashboard="{{ route('dashboard') }}">
    <section id="voice-panel" hidden aria-labelledby="voice-title">
        <header class="ei-header">
            <div><h2 id="voice-title">EI</h2><span>Asisten suara</span></div>
            <button type="button" data-action="close" aria-label="Tutup dan matikan mikrofon">×</button>
        </header>
        <div class="ei-stage">
            <button type="button" class="ei-orb" data-action="talk" aria-label="Mulai atau hentikan percakapan">
                <span class="ei-ring" aria-hidden="true"></span><span class="ei-core" aria-hidden="true">EI</span>
            </button>
            <p data-role="mic-status" role="status"></p>
            <label><input type="checkbox" data-role="standby"> Siaga mendengarkan perintah</label>
        </div>
        <div class="ei-conversation">
            <p data-role="transcript"></p>
            <p data-role="reply" aria-live="polite">Halo, saya EI. Apa yang ingin Anda lakukan?</p>
            <p data-role="audio-status" role="status"></p>
            <div class="ei-tools">
                <button type="button" data-action="help">Contoh perintah</button>
                <button type="button" data-action="replay"><i class="fa-solid fa-volume-high" aria-hidden="true"></i> Putar suara</button>
            </div>
            <div data-role="accounts"></div>
            <div data-role="decision" hidden>
                <button type="button" data-action="confirm">Simpan</button>
                <button type="button" data-action="cancel">Batal</button>
            </div>
            <a data-role="finance-link" href="{{ route('dashboard.finance') }}" hidden>Lihat transaksi dan saldo terbaru</a>
            <form><input aria-label="Perintah tertulis" placeholder="Ketik pesan untuk EI…" type="text" maxlength="300" autocomplete="off">
                <button type="submit" aria-label="Kirim">Kirim</button></form>
        </div>
    </section>
    <button type="button" data-action="mic" aria-controls="voice-panel" aria-expanded="false" aria-label="Bicara dengan EI">
        <i class="fa-solid fa-microphone" aria-hidden="true"></i> EI
    </button>
</aside>
<script type="module" src="{{ asset('js/voice/assistant.js') }}?v={{ filemtime(public_path('js/voice/assistant.js')) }}"></script>

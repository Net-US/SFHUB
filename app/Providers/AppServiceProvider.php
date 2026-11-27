<?php

namespace App\Providers;

use App\Models\SystemSetting;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        $this->loadMigrationsFrom([
            database_path('migrations/admin'),
            database_path('migrations/user'),
        ]);
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        try {
            $this->applySystemSettings();
        } catch (\Exception $e) {
            // Ignore while system_settings table is not ready.
        }
    }

    protected function applySystemSettings(): void
    {
        $settings = Cache::remember('system_settings_all', 3600, function () {
            return SystemSetting::all()->pluck('value', 'key')->toArray();
        });

        if (!empty($settings['timezone'])) {
            config(['app.timezone' => $settings['timezone']]);
            date_default_timezone_set($settings['timezone']);
        }

        if (!empty($settings['language'])) {
            config(['app.locale' => $settings['language']]);
            app()->setLocale($settings['language']);
        }

        if (!empty($settings['site_name'])) {
            config(['app.name' => $settings['site_name']]);
        }

        if (!empty($settings['mail_host'])) {
            config([
                'mail.mailers.smtp.host' => $settings['mail_host'],
                'mail.mailers.smtp.port' => $settings['mail_port'] ?? 587,
                'mail.mailers.smtp.username' => $settings['mail_username'] ?? null,
                'mail.mailers.smtp.password' => $settings['mail_password'] ?? null,
                'mail.mailers.smtp.encryption' => $settings['mail_encryption'] ?? 'tls',
                'mail.from.address' => $settings['mail_from_address'] ?? ($settings['contact_email'] ?? config('mail.from.address')),
                'mail.from.name' => $settings['mail_from_name'] ?? ($settings['site_name'] ?? config('mail.from.name')),
            ]);
        }

        if (!empty($settings['midtrans_server_key'])) {
            config([
                'midtrans.server_key' => $settings['midtrans_server_key'],
                'midtrans.client_key' => $settings['midtrans_client_key'] ?? null,
                'midtrans.is_production' => !($settings['midtrans_sandbox'] ?? true),
            ]);
        }

        if (!empty($settings['google_client_id'])) {
            config([
                'services.google.client_id' => $settings['google_client_id'],
                'services.google.client_secret' => $settings['google_client_secret'] ?? config('services.google.client_secret'),
                'services.google.redirect' => $settings['google_redirect_uri'] ?? config('services.google.redirect'),
            ]);
        }
    }
}

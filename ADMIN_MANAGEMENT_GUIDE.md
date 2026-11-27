# Panduan Pengelolaan Admin - SFHUB

Dokumen ini berisi struktur lengkap untuk sistem pengelolaan admin yang dapat digunakan di project Laravel lainnya.

## 📁 Struktur File Terkait Admin

```
app/
├── Http/
│   ├── Controllers/Admin/
│   │   ├── AdminDashboardController.php    # Dashboard & Analytics
│   │   ├── AdminUserController.php         # Manajemen User
│   │   ├── AdminRoleController.php         # Roles & Permissions
│   │   ├── SettingController.php           # System Settings & Backup
│   │   ├── BlogController.php              # Blog Management
│   │   ├── SubscriptionController.php      # Subscription Plans
│   │   ├── LandingPageController.php       # Landing Page Editor
│   │   ├── SeoController.php               # SEO Management
│   │   ├── FaqController.php               # FAQ Management
│   │   ├── LogController.php               # Activity & System Logs
│   │   └── AdminMediaController.php        # File Manager
│   └── Middleware/
│       └── AdminMiddleware.php             # Admin Access Control
├── Models/
│   ├── User.php                            # User dengan roles & permissions
│   ├── Role.php                            # Role model
│   ├── Permission.php                      # Permission model
│   ├── SystemSetting.php                   # Key-Value Settings
│   ├── Backup.php                          # Backup records
│   ├── ActivityLog.php                     # User activity logs
│   └── UserSubscription.php                # Subscription management
├── Policies/                               # Authorization policies
database/
├── migrations/
│   ├── 0001_01_01_000000_create_users_table.php
│   ├── 2026_03_20_000004_create_subscription_tables.php
│   ├── 2026_03_20_000005_create_logs_tables.php
│   ├── 2026_03_20_000006_create_system_tables.php
│   └── 2026_03_20_000010_create_roles_permissions_tables.php
└── seeders/                                # Default data seeders

resources/views/admin/                    # Admin Panel Views
├── dashboard.blade.php
├── users.blade.php
├── roles.blade.php
├── settings.blade.php
├── backups.blade.php
├── logs.blade.php
├── blog/
├── landing/
└── seo/
```

---

## 🗄️ Database Schema

### 1. Users Table (Extended)

```php
// Migration: database/migrations/0001_01_01_000000_create_users_table.php
Schema::create('users', function (Blueprint $table) {
    $table->id();
    $table->string('name');
    $table->string('email')->unique();
    $table->timestamp('email_verified_at')->nullable();
    $table->string('password');
    $table->string('avatar')->nullable();
    $table->string('role', 20)->default('student'); // admin, moderator, premium, free
    $table->string('plan', 20)->default('free');
    $table->json('preferences')->nullable();
    $table->boolean('is_active')->default(true);
    $table->rememberToken();
    $table->timestamps();
});
```

### 2. Roles & Permissions Tables

```php
// Migration: database/migrations/2026_03_20_000010_create_roles_permissions_tables.php

// Roles table
Schema::create('roles', function (Blueprint $table) {
    $table->id();
    $table->string('name');
    $table->string('slug')->unique();
    $table->text('description')->nullable();
    $table->integer('users_count')->default(0);
    $table->boolean('is_active')->default(true);
    $table->timestamps();
});

// Permissions table
Schema::create('permissions', function (Blueprint $table) {
    $table->id();
    $table->string('name');
    $table->string('slug')->unique();
    $table->string('module'); // Users, Content, Reports, etc.
    $table->text('description')->nullable();
    $table->timestamps();
});

// Role-Permission pivot
Schema::create('role_permission', function (Blueprint $table) {
    $table->foreignId('role_id')->constrained()->onDelete('cascade');
    $table->foreignId('permission_id')->constrained()->onDelete('cascade');
    $table->primary(['role_id', 'permission_id']);
});

// User-Role pivot
Schema::create('role_user', function (Blueprint $table) {
    $table->foreignId('user_id')->constrained()->onDelete('cascade');
    $table->foreignId('role_id')->constrained()->onDelete('cascade');
    $table->primary(['user_id', 'role_id']);
});
```

### 3. Subscription Tables

```php
// Migration: database/migrations/2026_03_20_000004_create_subscription_tables.php

Schema::create('subscription_plans', function (Blueprint $table) {
    $table->id();
    $table->string('name'); // Pro, Basic, Free
    $table->string('slug')->unique();
    $table->text('description')->nullable();
    $table->decimal('price_monthly', 12, 2)->default(0);
    $table->decimal('price_yearly', 12, 2)->default(0);
    $table->string('currency', 3)->default('IDR');
    $table->json('features')->nullable();
    $table->boolean('is_active')->default(true);
    $table->integer('sort_order')->default(0);
    $table->timestamps();
});

Schema::create('user_subscriptions', function (Blueprint $table) {
    $table->id();
    $table->foreignId('user_id')->constrained()->onDelete('cascade');
    $table->foreignId('subscription_plan_id')->constrained()->onDelete('cascade');
    $table->enum('status', ['active', 'cancelled', 'expired', 'pending'])->default('pending');
    $table->enum('billing_cycle', ['monthly', 'yearly'])->default('monthly');
    $table->decimal('amount_paid', 12, 2);
    $table->timestamp('starts_at');
    $table->timestamp('ends_at')->nullable();
    $table->timestamp('cancelled_at')->nullable();
    $table->string('payment_method')->nullable();
    $table->string('transaction_id')->nullable();
    $table->timestamps();
    
    $table->index(['user_id', 'status']);
    $table->index('ends_at');
});
```

### 4. System Settings & Backup Tables

```php
// Migration: database/migrations/2026_03_20_000006_create_system_tables.php

Schema::create('system_settings', function (Blueprint $table) {
    $table->id();
    $table->string('key')->unique();
    $table->text('value')->nullable();
    $table->string('type', 20)->default('string'); // string, integer, boolean, json
    $table->string('group', 50)->default('general'); // general, email, security, maintenance
    $table->text('description')->nullable();
    $table->boolean('is_public')->default(false);
    $table->timestamps();
    
    $table->index(['group', 'key']);
});

Schema::create('backups', function (Blueprint $table) {
    $table->id();
    $table->string('file_name');
    $table->string('file_path');
    $table->bigInteger('file_size');
    $table->enum('type', ['full', 'database', 'files'])->default('full');
    $table->enum('status', ['pending', 'completed', 'failed'])->default('pending');
    $table->text('notes')->nullable();
    $table->foreignId('created_by')->nullable()->constrained('users')->onDelete('set null');
    $table->timestamp('completed_at')->nullable();
    $table->timestamps();
    
    $table->index(['type', 'status']);
});
```

### 5. Activity Logs Table

```php
// Migration: database/migrations/2026_03_20_000005_create_logs_tables.php

Schema::create('activity_logs', function (Blueprint $table) {
    $table->id();
    $table->foreignId('user_id')->nullable()->constrained()->onDelete('set null');
    $table->string('action'); // create, update, delete, login, logout
    $table->string('entity_type')->nullable(); // User, BlogPost, etc.
    $table->unsignedBigInteger('entity_id')->nullable();
    $table->text('description')->nullable();
    $table->json('old_values')->nullable();
    $table->json('new_values')->nullable();
    $table->string('ip_address', 45)->nullable();
    $table->text('user_agent')->nullable();
    $table->timestamps();
    
    $table->index(['user_id', 'created_at']);
    $table->index(['entity_type', 'entity_id']);
    $table->index('action');
});

Schema::create('system_logs', function (Blueprint $table) {
    $table->id();
    $table->string('level'); // info, warning, error, critical
    $table->string('channel')->default('system');
    $table->text('message');
    $table->json('context')->nullable();
    $table->timestamp('logged_at');
    
    $table->index(['level', 'logged_at']);
});
```

---

## 🧩 Models

### User Model

```php
<?php
// app/Models/User.php

namespace App\Models;

use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Illuminate\Database\Eloquent\Factories\HasFactory;

class User extends Authenticatable
{
    use HasFactory, Notifiable;

    protected $fillable = [
        'name', 'username', 'email', 'password', 'google_id', 'avatar',
        'role', 'is_active', 'plan', 'preferences', 'occupation', 
        'phone', 'location', 'bio',
    ];

    protected $hidden = ['password', 'remember_token'];

    protected $casts = [
        'email_verified_at' => 'datetime',
        'preferences' => 'array',
        'is_active' => 'boolean',
    ];

    // Relationships
    public function roles()
    {
        return $this->belongsToMany(Role::class, 'role_user');
    }

    public function subscriptions()
    {
        return $this->hasMany(UserSubscription::class);
    }

    // Role & Permission Checks
    public function hasRole(string $roleSlug): bool
    {
        return $this->roles()->where('slug', $roleSlug)->exists();
    }

    public function hasPermission(string $permissionSlug): bool
    {
        foreach ($this->roles as $role) {
            if ($role->hasPermission($permissionSlug)) {
                return true;
            }
        }
        return false;
    }
}
```

### Role Model

```php
<?php
// app/Models/Role.php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;

class Role extends Model
{
    use HasFactory;

    protected $fillable = ['name', 'slug', 'description', 'users_count', 'is_active'];

    protected $casts = [
        'is_active' => 'boolean',
        'users_count' => 'integer',
    ];

    protected static function boot()
    {
        parent::boot();
        static::creating(function ($role) {
            if (empty($role->slug)) {
                $role->slug = \Illuminate\Support\Str::slug($role->name);
            }
        });
    }

    public function permissions(): BelongsToMany
    {
        return $this->belongsToMany(Permission::class, 'role_permission');
    }

    public function users(): BelongsToMany
    {
        return $this->belongsToMany(User::class, 'role_user');
    }

    public function hasPermission(string $permissionSlug): bool
    {
        return $this->permissions()->where('slug', $permissionSlug)->exists();
    }
}
```

### Permission Model

```php
<?php
// app/Models/Permission.php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Factories\HasFactory;

class Permission extends Model
{
    use HasFactory;

    protected $fillable = ['name', 'slug', 'module', 'description'];

    protected static function boot()
    {
        parent::boot();
        static::creating(function ($permission) {
            if (empty($permission->slug)) {
                $permission->slug = \Illuminate\Support\Str::slug($permission->name);
            }
        });
    }

    public function roles()
    {
        return $this->belongsToMany(Role::class, 'role_permission');
    }
}
```

### SystemSetting Model

```php
<?php
// app/Models/SystemSetting.php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Cache;

class SystemSetting extends Model
{
    protected $fillable = ['key', 'value', 'type', 'group', 'description', 'is_public'];

    protected $casts = [
        'is_public' => 'boolean',
    ];

    public static function get(string $key, $default = null)
    {
        $setting = Cache::remember('system_settings_all', 3600, function () {
            return self::all()->pluck('value', 'key')->toArray();
        });
        return $setting[$key] ?? $default;
    }

    public static function set(string $key, $value, string $type = 'string', string $group = 'general')
    {
        Cache::forget('system_settings_all');
        return self::updateOrCreate(
            ['key' => $key],
            ['value' => $value, 'type' => $type, 'group' => $group]
        );
    }
}
```

---

## 🔐 Middleware

### Admin Middleware

```php
<?php
// app/Http/Middleware/AdminMiddleware.php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Symfony\Component\HttpFoundation\Response;

class AdminMiddleware
{
    public function handle(Request $request, Closure $next): Response
    {
        if (!Auth::check() || Auth::user()->role !== 'admin') {
            abort(403, 'Akses ditolak. Halaman ini hanya untuk administrator.');
        }
        return $next($request);
    }
}
```

**Register in bootstrap/app.php:**
```php
->withMiddleware(function (Middleware $middleware) {
    $middleware->alias([
        'admin' => \App\Http\Middleware\AdminMiddleware::class,
    ]);
})
```

---

## 🛣️ Routes

```php
<?php
// routes/web.php

use App\Http\Controllers\Admin\AdminDashboardController;
use App\Http\Controllers\Admin\AdminUserController;
use App\Http\Controllers\Admin\AdminRoleController;
use App\Http\Controllers\Admin\SettingController;
use App\Http\Controllers\Admin\SubscriptionController;
use App\Http\Controllers\Admin\BlogController as AdminBlogController;
use App\Http\Controllers\Admin\LandingPageController;
use App\Http\Controllers\Admin\SeoController;
use App\Http\Controllers\Admin\FaqController;
use App\Http\Controllers\Admin\LogController;
use App\Http\Controllers\Admin\AdminMediaController;

// Admin Routes Group
Route::middleware(['auth', 'admin'])->prefix('admin')->name('admin.')->group(function () {
    
    // Dashboard
    Route::get('/', [AdminDashboardController::class, 'index'])->name('index');
    Route::get('/analytics', [AdminDashboardController::class, 'analytics'])->name('analytics');
    
    // User Management
    Route::get('/users', [AdminUserController::class, 'index'])->name('users');
    Route::get('/users/create', [AdminUserController::class, 'create'])->name('users.create');
    Route::post('/users', [AdminUserController::class, 'store'])->name('users.store');
    Route::get('/users/{user}', [AdminUserController::class, 'show'])->name('users.show');
    Route::put('/users/{user}', [AdminUserController::class, 'update'])->name('users.update');
    Route::delete('/users/{user}', [AdminUserController::class, 'destroy'])->name('users.destroy');
    Route::post('/users/{user}/toggle-status', [AdminUserController::class, 'toggleStatus'])->name('users.toggle');
    Route::get('/users-export', [AdminUserController::class, 'export'])->name('users.export');
    
    // Roles & Permissions
    Route::get('/roles', [AdminRoleController::class, 'index'])->name('roles.index');
    Route::get('/roles/list', [AdminRoleController::class, 'getRoles'])->name('roles.list');
    Route::post('/roles', [AdminRoleController::class, 'storeRole'])->name('roles.store');
    Route::put('/roles/{role}', [AdminRoleController::class, 'updateRole'])->name('roles.update');
    Route::delete('/roles/{role}', [AdminRoleController::class, 'deleteRole'])->name('roles.destroy');
    Route::post('/roles/seed', [AdminRoleController::class, 'seedDefaults'])->name('roles.seed');
    
    Route::get('/permissions', [AdminRoleController::class, 'getPermissions'])->name('permissions.list');
    Route::post('/permissions', [AdminRoleController::class, 'storePermission'])->name('permissions.store');
    Route::put('/permissions/{permission}', [AdminRoleController::class, 'updatePermission'])->name('permissions.update');
    Route::delete('/permissions/{permission}', [AdminRoleController::class, 'deletePermission'])->name('permissions.destroy');
    
    Route::get('/users/{user}/roles', [AdminRoleController::class, 'getUserRoles'])->name('users.roles');
    Route::post('/users/{user}/roles', [AdminRoleController::class, 'assignRoleToUser'])->name('users.roles.assign');
    
    // Subscriptions
    Route::get('/subscriptions', [SubscriptionController::class, 'getSubscriptions'])->name('subscriptions');
    Route::get('/subscriptions/plans', [SubscriptionController::class, 'getPlans'])->name('subscriptions.plans.index');
    Route::post('/subscriptions/plans', [SubscriptionController::class, 'storePlan'])->name('subscriptions.store');
    Route::put('/subscriptions/plans/{plan}', [SubscriptionController::class, 'updatePlan'])->name('subscriptions.plans.update');
    Route::delete('/subscriptions/plans/{plan}', [SubscriptionController::class, 'destroyPlan'])->name('subscriptions.plans.destroy');
    Route::patch('/subscriptions/plans/{plan}/toggle', [SubscriptionController::class, 'togglePlan'])->name('subscriptions.plans.toggle');
    
    // Blog Management
    Route::get('/blog', [AdminBlogController::class, 'index'])->name('blog.index');
    Route::get('/blog/create', [AdminBlogController::class, 'create'])->name('blog.create');
    Route::post('/blog', [AdminBlogController::class, 'store'])->name('blog.store');
    Route::get('/blog/{post}/edit', [AdminBlogController::class, 'edit'])->name('blog.edit');
    Route::put('/blog/{post}', [AdminBlogController::class, 'update'])->name('blog.update');
    Route::delete('/blog/{post}', [AdminBlogController::class, 'destroy'])->name('blog.destroy');
    
    // FAQ Management
    Route::get('/faq', [FaqController::class, 'index'])->name('faq.index');
    Route::post('/faq', [FaqController::class, 'store'])->name('faq.store');
    Route::put('/faq/{faq}', [FaqController::class, 'update'])->name('faq.update');
    Route::delete('/faq/{faq}', [FaqController::class, 'destroy'])->name('faq.destroy');
    
    // Landing Page
    Route::get('/landing', [LandingPageController::class, 'index'])->name('landing');
    Route::post('/landing/save-all', [LandingPageController::class, 'saveAll'])->name('landing.save');
    Route::post('/landing/upload-image', [LandingPageController::class, 'uploadHeroImage'])->name('landing.upload-image');
    
    // SEO
    Route::get('/seo', [SeoController::class, 'index'])->name('seo.index');
    Route::put('/seo/global', [SeoController::class, 'updateGlobalSettings'])->name('seo.global.update');
    
    // System Settings
    Route::get('/settings', [SettingController::class, 'index'])->name('settings.index');
    Route::post('/settings/save', [SettingController::class, 'saveSettings'])->name('settings.save');
    Route::post('/settings/clear-cache', [SettingController::class, 'clearCache'])->name('settings.cache.clear');
    Route::post('/settings/test-email', [SettingController::class, 'testEmail'])->name('settings.test-email');
    
    // Backup Management
    Route::get('/settings/backups', [SettingController::class, 'backups'])->name('settings.backups');
    Route::post('/backups/create', [SettingController::class, 'createBackup'])->name('backups.create');
    Route::get('/settings/backups/{backup}/download', [SettingController::class, 'downloadBackup'])->name('settings.backups.download');
    Route::delete('/settings/backups/{backup}', [SettingController::class, 'destroyBackup'])->name('settings.backups.destroy');
    Route::post('/backups/config', [SettingController::class, 'configBackup'])->name('backups.config');
    
    // Activity Logs
    Route::get('/logs', [LogController::class, 'index'])->name('logs.index');
    Route::get('/logs/activity/{activityLog}', [LogController::class, 'showActivityLog'])->name('logs.activity.show');
    Route::delete('/logs/activity', [LogController::class, 'clearActivityLogs'])->name('logs.activity.clear');
    Route::get('/logs/export', [LogController::class, 'exportLogs'])->name('logs.export');
    
    // Media Manager
    Route::get('/media', [AdminMediaController::class, 'index'])->name('media.index');
    Route::get('/media/list', [AdminMediaController::class, 'getMedia'])->name('media.list');
    Route::post('/media/upload', [AdminMediaController::class, 'upload'])->name('media.upload');
    Route::delete('/media/{media}', [AdminMediaController::class, 'destroy'])->name('media.destroy');
});
```

---

## 🎮 Controllers

### AdminUserController

```php
<?php
// app/Http/Controllers/Admin/AdminUserController.php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Models\UserSubscription;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;

class AdminUserController extends Controller
{
    public function index(Request $request)
    {
        $query = User::with(['subscriptions.plan']);
        
        // Search filter
        if ($search = $request->get('search')) {
            $query->where(function ($q) use ($search) {
                $q->where('name', 'like', "%{$search}%")
                  ->orWhere('email', 'like', "%{$search}%");
            });
        }
        
        // Status filter
        if ($filter = $request->get('filter', 'all') !== 'all') {
            $query->where('is_active', $filter === 'active');
        }
        
        $users = $query->latest()->paginate($request->get('per_page', 20));
        return view('admin.users', compact('users', 'search', 'filter'));
    }

    public function create()
    {
        return view('admin.users-create');
    }

    public function store(Request $request)
    {
        $validated = $request->validate([
            'name' => 'required|string|max:255',
            'email' => 'required|email|unique:users,email',
            'role' => 'required|in:admin,moderator,premium,free',
            'password' => 'required|string|min:8',
            'plan' => 'nullable|string|exists:subscription_plans,slug',
            'is_active' => 'boolean',
        ]);

        $user = User::create([
            'name' => $validated['name'],
            'email' => $validated['email'],
            'role' => $validated['role'],
            'password' => Hash::make($validated['password']),
            'is_active' => $validated['is_active'] ?? true,
            'email_verified_at' => now(),
        ]);

        // Assign subscription plan if specified
        if (!empty($validated['plan'])) {
            $plan = \App\Models\SubscriptionPlan::where('slug', $validated['plan'])->first();
            if ($plan) {
                UserSubscription::create([
                    'user_id' => $user->id,
                    'subscription_plan_id' => $plan->id,
                    'status' => 'active',
                    'billing_cycle' => 'monthly',
                    'amount_paid' => $plan->price_monthly,
                    'starts_at' => now(),
                    'ends_at' => now()->addMonth(),
                ]);
            }
        }

        return redirect()->route('admin.users')->with('success', 'User created successfully');
    }

    public function show(User $user)
    {
        return response()->json([
            'id' => $user->id,
            'name' => $user->name,
            'email' => $user->email,
            'role' => $user->role,
            'status' => $user->status ?? 'active',
            'plan' => $user->subscriptions->first()?->plan->slug ?? 'free',
            'subscriptions' => $user->subscriptions->map(fn($sub) => [
                'plan' => $sub->plan->name,
                'status' => $sub->status,
                'starts_at' => $sub->starts_at->format('Y-m-d'),
                'ends_at' => $sub->ends_at->format('Y-m-d'),
            ]),
            'created_at' => $user->created_at->format('Y-m-d H:i:s'),
        ]);
    }

    public function update(Request $request, User $user)
    {
        $validated = $request->validate([
            'name' => 'sometimes|string|max:255',
            'email' => 'sometimes|email|unique:users,email,' . $user->id,
            'role' => 'sometimes|in:admin,moderator,premium,free',
            'is_active' => 'sometimes|boolean',
            'password' => 'sometimes|string|min:8',
        ]);

        if (isset($validated['password'])) {
            $validated['password'] = Hash::make($validated['password']);
        }

        $user->update($validated);

        return response()->json([
            'message' => 'User updated successfully',
            'user' => $user->fresh(),
        ]);
    }

    public function destroy(User $user)
    {
        $user->delete();
        return response()->json(['message' => 'User deleted successfully']);
    }

    public function toggleStatus(User $user)
    {
        $user->is_active = !$user->is_active;
        $user->save();
        return redirect()->back()->with('success', 'User status updated');
    }

    public function export(Request $request)
    {
        $users = User::all();
        $csv = "ID,Name,Email,Role,Status,Joined\n";
        foreach ($users as $user) {
            $csv .= "{$user->id},\"{$user->name}\",{$user->email},{$user->role},{$user->status},{$user->created_at->format('Y-m-d')}\n";
        }
        return response($csv)
            ->header('Content-Type', 'text/csv')
            ->header('Content-Disposition', 'attachment; filename="users-' . date('Y-m-d') . '.csv"');
    }
}
```

### AdminRoleController

```php
<?php
// app/Http/Controllers/Admin/AdminRoleController.php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Permission;
use App\Models\Role;
use App\Models\User;
use Illuminate\Http\Request;

class AdminRoleController extends Controller
{
    public function index()
    {
        $roles = Role::withCount('users')->get();
        $permissions = Permission::orderBy('module')->get();
        $modules = Permission::select('module')->distinct()->pluck('module');
        return view('admin.roles', compact('roles', 'permissions', 'modules'));
    }

    public function getRoles()
    {
        $roles = Role::with('permissions')
            ->withCount('users')
            ->get()
            ->map(fn($role) => [
                'id' => $role->id,
                'name' => $role->name,
                'slug' => $role->slug,
                'description' => $role->description,
                'users_count' => $role->users_count,
                'is_active' => $role->is_active,
                'permissions' => $role->permissions->pluck('slug'),
            ]);
        return response()->json($roles);
    }

    public function storeRole(Request $request)
    {
        $validated = $request->validate([
            'name' => 'required|string|max:255',
            'slug' => 'nullable|string|max:255|unique:roles',
            'description' => 'nullable|string',
            'permissions' => 'array',
            'permissions.*' => 'exists:permissions,id',
        ]);

        $role = Role::create([
            'name' => $validated['name'],
            'slug' => $validated['slug'] ?? null,
            'description' => $validated['description'] ?? null,
            'is_active' => true,
        ]);

        if (!empty($validated['permissions'])) {
            $role->permissions()->attach($validated['permissions']);
        }

        return response()->json([
            'success' => true,
            'message' => 'Role created successfully',
            'role' => $role->load('permissions'),
        ]);
    }

    public function updateRole(Request $request, Role $role)
    {
        $validated = $request->validate([
            'name' => 'required|string|max:255',
            'description' => 'nullable|string',
            'permissions' => 'array',
            'permissions.*' => 'exists:permissions,id',
            'is_active' => 'boolean',
        ]);

        $role->update([
            'name' => $validated['name'],
            'description' => $validated['description'] ?? $role->description,
            'is_active' => $validated['is_active'] ?? $role->is_active,
        ]);

        if (isset($validated['permissions'])) {
            $role->permissions()->sync($validated['permissions']);
        }

        return response()->json([
            'success' => true,
            'message' => 'Role updated successfully',
            'role' => $role->load('permissions'),
        ]);
    }

    public function deleteRole(Role $role)
    {
        if ($role->slug === 'super-admin') {
            return response()->json([
                'success' => false,
                'message' => 'Cannot delete super admin role',
            ], 403);
        }
        $role->delete();
        return response()->json(['success' => true, 'message' => 'Role deleted successfully']);
    }

    public function assignRoleToUser(Request $request, User $user)
    {
        $validated = $request->validate([
            'role_ids' => 'required|array',
            'role_ids.*' => 'exists:roles,id',
        ]);

        $user->roles()->sync($validated['role_ids']);

        return response()->json([
            'success' => true,
            'message' => 'Roles assigned successfully',
            'user' => $user->load('roles'),
        ]);
    }

    public function seedDefaults()
    {
        $roles = [
            ['name' => 'Super Admin', 'slug' => 'super-admin', 'description' => 'Full access to all features'],
            ['name' => 'Admin', 'slug' => 'admin', 'description' => 'Manage users and content'],
            ['name' => 'Moderator', 'slug' => 'moderator', 'description' => 'Moderate content and users'],
            ['name' => 'Premium User', 'slug' => 'premium', 'description' => 'Premium features access'],
            ['name' => 'Free User', 'slug' => 'free', 'description' => 'Basic features access'],
        ];

        $permissions = [
            ['name' => 'Manage Users', 'slug' => 'manage_users', 'module' => 'Users'],
            ['name' => 'Edit Users', 'slug' => 'edit_users', 'module' => 'Users'],
            ['name' => 'View Users', 'slug' => 'view_users', 'module' => 'Users'],
            ['name' => 'Delete Users', 'slug' => 'delete_users', 'module' => 'Users'],
            ['name' => 'Manage Content', 'slug' => 'manage_content', 'module' => 'Content'],
            ['name' => 'Manage Blog', 'slug' => 'manage_blog', 'module' => 'Content'],
            ['name' => 'Manage FAQ', 'slug' => 'manage_faq', 'module' => 'Content'],
            ['name' => 'View Reports', 'slug' => 'view_reports', 'module' => 'Reports'],
            ['name' => 'View Analytics', 'slug' => 'view_analytics', 'module' => 'Reports'],
            ['name' => 'Manage Settings', 'slug' => 'manage_settings', 'module' => 'Settings'],
            ['name' => 'Manage SEO', 'slug' => 'manage_seo', 'module' => 'Settings'],
            ['name' => 'View Logs', 'slug' => 'view_logs', 'module' => 'Settings'],
        ];

        foreach ($roles as $role) {
            Role::firstOrCreate(['slug' => $role['slug']], $role);
        }

        foreach ($permissions as $permission) {
            Permission::firstOrCreate(['slug' => $permission['slug']], $permission);
        }

        // Assign all permissions to super admin
        $superAdmin = Role::where('slug', 'super-admin')->first();
        if ($superAdmin) {
            $allPermissionIds = Permission::pluck('id');
            $superAdmin->permissions()->sync($allPermissionIds);
        }

        return response()->json(['success' => true, 'message' => 'Defaults seeded successfully']);
    }
}
```

### SettingController (Core Functions)

```php
<?php
// app/Http/Controllers/Admin/SettingController.php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Backup;
use App\Models\SystemSetting;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use ZipArchive;

class SettingController extends Controller
{
    // System Settings
    public function saveSettings(Request $request)
    {
        $data = $request->validate([
            'site_name' => 'sometimes|string|max:255',
            'site_url' => 'sometimes|url|max:255',
            'timezone' => 'sometimes|string|max:50',
            'language' => 'sometimes|in:id,en',
            'contact_email' => 'sometimes|email|max:255',
            'maintenance_mode' => 'sometimes|boolean',
            'user_registration' => 'sometimes|boolean',
        ]);

        foreach ($data as $key => $value) {
            $type = is_bool($value) ? 'boolean' : 'string';
            SystemSetting::updateOrCreate(
                ['key' => $key],
                ['value' => (string) $value, 'type' => $type, 'group' => $this->resolveGroup($key)]
            );
        }

        Cache::forget('system_settings_all');
        
        // Handle maintenance mode
        if (isset($data['maintenance_mode'])) {
            $data['maintenance_mode'] 
                ? Artisan::call('down', ['--message' => $data['maintenance_message'] ?? 'Maintenance.'])
                : Artisan::call('up');
        }

        return response()->json(['success' => true, 'message' => 'Settings saved']);
    }

    // Backup Management
    public function createBackup(Request $request)
    {
        $validated = $request->validate([
            'type' => 'sometimes|in:full,database,files',
            'notes' => 'nullable|string',
        ]);

        $type = $validated['type'] ?? 'full';
        $filename = 'backup_' . date('Y-m-d_H-i-s') . '_' . $type . '.zip';
        $path = storage_path('app/backups/' . $filename);

        if (!is_dir(storage_path('app/backups'))) {
            mkdir(storage_path('app/backups'), 0755, true);
        }

        $backup = Backup::create([
            'file_name' => $filename,
            'file_path' => $path,
            'file_size' => 0,
            'type' => $type,
            'status' => 'pending',
            'notes' => $validated['notes'] ?? null,
            'created_by' => Auth::id(),
        ]);

        try {
            $zip = new ZipArchive();
            $zip->open($path, ZipArchive::CREATE | ZipArchive::OVERWRITE);

            if (in_array($type, ['database', 'full'])) {
                $zip->addFromString('database.sql', $this->generateDatabaseDumpSql());
            }

            if (in_array($type, ['files', 'full'])) {
                $this->appendApplicationFilesToZip($zip);
            }

            $zip->close();

            $backup->update([
                'status' => 'completed',
                'completed_at' => now(),
                'file_size' => file_exists($path) ? filesize($path) : 0,
            ]);

            return response()->json(['success' => true, 'message' => 'Backup created', 'backup' => $backup->fresh()]);
        } catch (\Throwable $e) {
            $backup->update(['status' => 'failed', 'completed_at' => now()]);
            return response()->json(['success' => false, 'message' => 'Backup failed: ' . $e->getMessage()], 500);
        }
    }

    private function generateDatabaseDumpSql(): string
    {
        $connection = DB::connection();
        $databaseName = $connection->getDatabaseName();
        $dump = [];
        $dump[] = '-- SQL Backup - Generated: ' . now()->toDateTimeString();
        $dump[] = 'SET FOREIGN_KEY_CHECKS=0;';

        $tables = collect($connection->select('SHOW TABLES'))
            ->map(fn($row) => (array) $row)
            ->map(fn($row) => (string) reset($row))
            ->values();

        foreach ($tables as $table) {
            $createTable = $connection->select("SHOW CREATE TABLE `{$table}`");
            $createSql = (array) ($createTable[0] ?? []);
            $sql = $createSql['Create Table'] ?? array_values($createSql)[1] ?? null;
            
            if (!$sql) continue;

            $dump[] = "DROP TABLE IF EXISTS `{$table}`;";
            $dump[] = $sql . ';';

            $rows = $connection->table($table)->get();
            foreach ($rows as $row) {
                $data = (array) $row;
                $columns = implode(', ', array_map(fn($col) => "`{$col}`", array_keys($data)));
                $values = implode(', ', array_map(fn($val) => $this->convertValueToSql($val), array_values($data)));
                $dump[] = "INSERT INTO `{$table}` ({$columns}) VALUES ({$values});";
            }
        }

        $dump[] = 'SET FOREIGN_KEY_CHECKS=1;';
        return implode("\n", $dump) . "\n";
    }

    private function convertValueToSql($value): string
    {
        if ($value === null) return 'NULL';
        if (is_bool($value)) return $value ? '1' : '0';
        if (is_int($value) || is_float($value)) return (string) $value;
        return DB::connection()->getPdo()->quote((string) $value);
    }

    public function clearCache()
    {
        Cache::flush();
        Artisan::call('cache:clear');
        Artisan::call('config:clear');
        Artisan::call('view:clear');
        Artisan::call('route:clear');
        return response()->json(['message' => 'All caches cleared']);
    }

    private function resolveGroup(string $key): string
    {
        if (str_starts_with($key, 'mail_')) return 'email';
        if (str_starts_with($key, 'social_')) return 'social';
        if (str_starts_with($key, 'maintenance')) return 'maintenance';
        return 'general';
    }
}
```

---

## 📝 Cara Menggunakan di Project Lain

### 1. Copy Migration Files

Salin file migration berikut ke project baru:
- `0001_01_01_000000_create_users_table.php` (modifikasi dengan field role, plan, is_active)
- `2026_03_20_000004_create_subscription_tables.php`
- `2026_03_20_000005_create_logs_tables.php`
- `2026_03_20_000006_create_system_tables.php`
- `2026_03_20_000010_create_roles_permissions_tables.php`

### 2. Copy Model Files

Salin model ke `app/Models/`:
- `User.php`
- `Role.php`
- `Permission.php`
- `SystemSetting.php`
- `Backup.php`
- `ActivityLog.php`

### 3. Copy Controllers

Salin ke `app/Http/Controllers/Admin/`:
- `AdminUserController.php`
- `AdminRoleController.php`
- `SettingController.php`

### 4. Copy Middleware

Salin ke `app/Http/Middleware/`:
- `AdminMiddleware.php`

Daftarkan di `bootstrap/app.php`:
```php
$middleware->alias([
    'admin' => \App\Http\Middleware\AdminMiddleware::class,
]);
```

### 5. Setup Routes

Tambahkan ke `routes/web.php` sesuai contoh di atas.

### 6. Run Migrations

```bash
php artisan migrate
```

### 7. Seed Default Data

```bash
php artisan tinker
// Jalankan: (new \App\Http\Controllers\Admin\AdminRoleController)->seedDefaults();
```

### 8. Create Admin Views

Buat folder `resources/views/admin/` dan copy view files atau buat view sesuai kebutuhan.

---

## 🔑 Permission Modules Default

| Module | Permissions |
|--------|-------------|
| Users | manage_users, edit_users, view_users, delete_users |
| Content | manage_content, manage_blog, manage_faq, manage_landing |
| Reports | view_reports, view_analytics |
| Settings | manage_settings, manage_seo, view_logs |
| Features | access_premium_features, unlimited_tasks, priority_support, export_data, basic_features |

---

## 📊 Role Hierarchy

1. **Super Admin** - Full access to all features
2. **Admin** - Manage users and content
3. **Moderator** - Moderate content and users
4. **Premium User** - Premium features access
5. **Free User** - Basic features access

---

*Dokumen ini dapat disesuaikan dengan kebutuhan project spesifik Anda.*

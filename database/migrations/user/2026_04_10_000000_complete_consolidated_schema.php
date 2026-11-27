<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            if (! Schema::hasColumn('users', 'username')) {
                $table->string('username')->nullable()->unique()->after('name');
            }
            if (! Schema::hasColumn('users', 'google_id')) {
                $table->string('google_id')->nullable()->unique()->after('email');
            }
            if (! Schema::hasColumn('users', 'is_active')) {
                $table->boolean('is_active')->default(true)->after('role');
            }
            if (! Schema::hasColumn('users', 'occupation')) {
                $table->string('occupation', 100)->nullable()->after('preferences');
            }
            if (! Schema::hasColumn('users', 'phone')) {
                $table->string('phone', 20)->nullable()->after('occupation');
            }
            if (! Schema::hasColumn('users', 'location')) {
                $table->string('location', 100)->nullable()->after('phone');
            }
            if (! Schema::hasColumn('users', 'bio')) {
                $table->text('bio')->nullable()->after('location');
            }
        });

        Schema::table('workspaces', function (Blueprint $table) {
            if (! Schema::hasColumn('workspaces', 'sort_order')) {
                $table->integer('sort_order')->default(0)->after('icon');
            }
            if (! Schema::hasColumn('workspaces', 'is_active')) {
                $table->boolean('is_active')->default(true)->after('sort_order');
            }
        });

        Schema::table('investment_instruments', function (Blueprint $table) {
            if (! Schema::hasColumn('investment_instruments', 'finance_account_id')) {
                $table->foreignId('finance_account_id')
                    ->nullable()
                    ->after('user_id')
                    ->constrained('finance_accounts')
                    ->nullOnDelete();
            }
        });

        Schema::table('assets', function (Blueprint $table) {
            if (! Schema::hasColumn('assets', 'category')) {
                $table->string('category', 50)->nullable()->after('name');
            }
        });

        Schema::table('subjects', function (Blueprint $table) {
            if (! Schema::hasColumn('subjects', 'progress')) {
                $table->integer('progress')->default(0)->after('is_active');
            }
            if (! Schema::hasColumn('subjects', 'drive_link')) {
                $table->string('drive_link')->nullable()->after('progress');
            }
            if (! Schema::hasColumn('subjects', 'notes')) {
                $table->text('notes')->nullable()->after('drive_link');
            }
        });

        Schema::table('tasks', function (Blueprint $table) {
            if (! Schema::hasColumn('tasks', 'linked_subject_id')) {
                $table->foreignId('linked_subject_id')
                    ->nullable()
                    ->after('user_id')
                    ->constrained('subjects')
                    ->nullOnDelete();
            }
            if (! Schema::hasColumn('tasks', 'task_type')) {
                $table->string('task_type')->nullable()->after('category');
            }
            if (! Schema::hasColumn('tasks', 'notes')) {
                $table->text('notes')->nullable()->after('description');
            }
            if (! Schema::hasColumn('tasks', 'deadline')) {
                $table->date('deadline')->nullable()->after('due_date');
            }
            if (! Schema::hasColumn('tasks', 'drive_link')) {
                $table->string('drive_link')->nullable()->after('notes');
            }
            if (! Schema::hasColumn('tasks', 'project_mode')) {
                $table->string('project_mode')
                    ->default('simple')
                    ->after('project_type')
                    ->comment('sequential=berjenjang, simple=mandiri');
            }
        });

        Schema::table('pkl_logs', function (Blueprint $table) {
            if (! Schema::hasColumn('pkl_logs', 'task')) {
                $table->string('task')->nullable()->after('activity');
            }
            if (! Schema::hasColumn('pkl_logs', 'category')) {
                $table->string('category')->nullable()->after('task');
            }
            if (! Schema::hasColumn('pkl_logs', 'hours')) {
                $table->decimal('hours', 4, 1)->default(0)->after('category');
            }
            if (! Schema::hasColumn('pkl_logs', 'status')) {
                $table->enum('status', ['done', 'todo', 'in_progress'])->default('done')->after('hours');
            }
            if (! Schema::hasColumn('pkl_logs', 'notes')) {
                $table->text('notes')->nullable()->after('description');
            }
        });

        Schema::table('schedules', function (Blueprint $table) {
            if (! Schema::hasColumn('schedules', 'title')) {
                $table->string('title')->nullable()->after('user_id');
            }
            if (! Schema::hasColumn('schedules', 'day_of_week')) {
                $table->string('day_of_week')->nullable()->after('title');
            }
            if (! Schema::hasColumn('schedules', 'priority')) {
                $table->string('priority')->nullable()->after('type');
            }
            if (! Schema::hasColumn('schedules', 'color')) {
                $table->string('color', 20)->nullable()->after('priority');
            }
            if (! Schema::hasColumn('schedules', 'is_active')) {
                $table->boolean('is_active')->default(true)->after('is_recurring');
            }
            if (! Schema::hasColumn('schedules', 'frequency')) {
                $table->string('frequency')->default('weekly')->after('is_active');
            }
            if (! Schema::hasColumn('schedules', 'days_of_week')) {
                $table->string('days_of_week')->nullable()->after('frequency');
            }
            if (! Schema::hasColumn('schedules', 'day_of_month')) {
                $table->unsignedTinyInteger('day_of_month')->nullable()->after('days_of_week');
            }
            if (! Schema::hasColumn('schedules', 'start_date')) {
                $table->date('start_date')->nullable()->after('day_of_month');
            }
            if (! Schema::hasColumn('schedules', 'end_date')) {
                $table->date('end_date')->nullable()->after('start_date');
            }
            if (! Schema::hasColumn('schedules', 'notes')) {
                $table->text('notes')->nullable()->after('end_date');
            }
            $table->string('day')->nullable()->change();
        });

        Schema::table('pkl_schedules', function (Blueprint $table) {
            if (! Schema::hasColumn('pkl_schedules', 'start_time_2')) {
                $table->time('start_time_2')->nullable()->after('end_time');
            }
            if (! Schema::hasColumn('pkl_schedules', 'end_time_2')) {
                $table->time('end_time_2')->nullable()->after('start_time_2');
            }
        });

        Schema::table('calendar_events', function (Blueprint $table) {
            if (! Schema::hasColumn('calendar_events', 'end_date')) {
                $table->date('end_date')->nullable()->after('start_time');
            }
        });

        Schema::table('subject_sessions', function (Blueprint $table) {
            if (! Schema::hasColumn('subject_sessions', 'material_link')) {
                $table->string('material_link')->nullable()->after('notes');
            }
        });
    }

    public function down(): void
    {
        Schema::table('subject_sessions', function (Blueprint $table) {
            $table->dropColumn('material_link');
        });

        Schema::table('calendar_events', function (Blueprint $table) {
            $table->dropColumn('end_date');
        });

        Schema::table('pkl_schedules', function (Blueprint $table) {
            $table->dropColumn(['start_time_2', 'end_time_2']);
        });

        Schema::table('schedules', function (Blueprint $table) {
            $table->dropColumn([
                'title',
                'day_of_week',
                'priority',
                'color',
                'is_active',
                'frequency',
                'days_of_week',
                'day_of_month',
                'start_date',
                'end_date',
                'notes',
            ]);
            $table->string('day')->nullable(false)->change();
        });

        Schema::table('pkl_logs', function (Blueprint $table) {
            $table->dropColumn(['task', 'category', 'hours', 'status', 'notes']);
        });

        Schema::table('tasks', function (Blueprint $table) {
            $table->dropForeign(['linked_subject_id']);
            $table->dropColumn([
                'linked_subject_id',
                'task_type',
                'notes',
                'deadline',
                'drive_link',
                'project_mode',
            ]);
        });

        Schema::table('subjects', function (Blueprint $table) {
            $table->dropColumn(['progress', 'drive_link', 'notes']);
        });

        Schema::table('assets', function (Blueprint $table) {
            $table->dropColumn('category');
        });

        Schema::table('investment_instruments', function (Blueprint $table) {
            $table->dropForeign(['finance_account_id']);
            $table->dropColumn('finance_account_id');
        });

        Schema::table('workspaces', function (Blueprint $table) {
            $table->dropColumn(['sort_order', 'is_active']);
        });

        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn([
                'username',
                'google_id',
                'is_active',
                'occupation',
                'phone',
                'location',
                'bio',
            ]);
        });
    }
};

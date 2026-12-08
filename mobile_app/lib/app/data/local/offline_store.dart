import 'dart:convert';

import 'package:get/get.dart';
import 'package:path/path.dart' as p;
import 'package:sqflite/sqflite.dart';

/// Persistent on-device store for the rider:
///  * `pending_actions` — the offline action queue (survives app restarts);
///  * `kv` — cached route and the server-issued shift authorization.
class OfflineStore extends GetxService {
  late Database _db;

  Future<OfflineStore> init() async {
    _db = await openDatabase(
      p.join(await getDatabasesPath(), 'subah_offline.db'),
      version: 1,
      onCreate: (db, _) async {
        await db.execute('''
          CREATE TABLE pending_actions (
            client_mutation_id TEXT PRIMARY KEY,
            delivery_id TEXT NOT NULL,
            delivery_date TEXT NOT NULL,
            action TEXT NOT NULL,
            reason TEXT,
            device_recorded_at TEXT NOT NULL,
            proof TEXT,
            status TEXT NOT NULL,
            message TEXT,
            created_at TEXT NOT NULL
          )''');
        await db.execute('CREATE TABLE kv (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
      },
    );
    return this;
  }

  Future<void> putJson(String key, Object value) =>
      _db.insert('kv', {'key': key, 'value': jsonEncode(value)}, conflictAlgorithm: ConflictAlgorithm.replace);

  Future<Map<String, dynamic>?> getJson(String key) async {
    final r = await _db.query('kv', where: 'key = ?', whereArgs: [key]);
    return r.isEmpty ? null : jsonDecode(r.first['value'] as String) as Map<String, dynamic>;
  }

  Future<void> remove(String key) => _db.delete('kv', where: 'key = ?', whereArgs: [key]);

  Future<void> enqueue(Map<String, Object?> action) =>
      _db.insert('pending_actions', action, conflictAlgorithm: ConflictAlgorithm.ignore);

  Future<List<Map<String, dynamic>>> actions({String? status}) async {
    final rows = await _db.query('pending_actions', where: status == null ? null : 'status = ?', whereArgs: status == null ? null : [status], orderBy: 'created_at ASC');
    return rows.map((r) => Map<String, dynamic>.from(r)).toList();
  }

  Future<void> updateStatus(String id, String status, String? message) =>
      _db.update('pending_actions', {'status': status, 'message': message}, where: 'client_mutation_id = ?', whereArgs: [id]);

  Future<void> clearSettled() => _db.delete('pending_actions', where: "status IN ('APPLIED','DUPLICATE')");

  Future<void> clearAll() async {
    await _db.delete('pending_actions');
    await _db.delete('kv');
  }
}

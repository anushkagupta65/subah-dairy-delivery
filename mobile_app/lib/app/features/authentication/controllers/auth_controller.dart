import 'package:flutter/material.dart';
import 'package:get/get.dart';

import '../../../core/routes/app_routes.dart';
import '../../../core/services/api_client.dart';
import '../../../core/services/session_service.dart';
import '../../../data/repositories/auth_repository.dart';

class AuthController extends GetxController {
  final _repo = AuthRepository();
  final phoneCtrl = TextEditingController();
  final otpCtrl = TextEditingController();
  final loading = false.obs;
  final error = RxnString();
  final isNewUser = false.obs;

  String get phone => phoneCtrl.text.replaceAll(RegExp(r'\D'), '');

  String? validatePhone() {
    if (!RegExp(r'^[6-9]\d{9}$').hasMatch(phone)) return 'Enter a valid 10-digit mobile number';
    return null;
  }

  Future<void> requestOtp() async {
    error.value = validatePhone();
    if (error.value != null) return;
    loading.value = true;
    try {
      final r = await _repo.requestOtp(phone);
      isNewUser.value = r['isNewUser'] == true;
      otpCtrl.clear();
      Get.toNamed(AppRoutes.otp);
    } on ApiException catch (e) {
      error.value = e.message;
    } finally {
      loading.value = false;
    }
  }

  Future<void> verify() async {
    if (otpCtrl.text.length != 6) {
      error.value = 'Enter the 6-digit OTP';
      return;
    }
    loading.value = true;
    error.value = null;
    try {
      final user = await _repo.verifyOtp(phone, otpCtrl.text);
      routeForRole(user.role);
    } on ApiException catch (e) {
      error.value = e.message;
    } finally {
      loading.value = false;
    }
  }

  static void routeForRole(UserRole role) {
    switch (role) {
      case UserRole.rider:
        Get.offAllNamed(AppRoutes.rider);
      case UserRole.consumer:
        Get.offAllNamed(AppRoutes.consumer);
      case UserRole.admin:
        Get.find<SessionService>().clear();
        Get.offAllNamed(AppRoutes.login);
        Get.snackbar('Admin account', 'Admins use the Subah web panel.', snackPosition: SnackPosition.BOTTOM);
    }
  }

  @override
  void onClose() {
    phoneCtrl.dispose();
    otpCtrl.dispose();
    super.onClose();
  }
}

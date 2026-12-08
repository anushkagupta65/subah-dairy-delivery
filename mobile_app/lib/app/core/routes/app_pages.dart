import 'package:get/get.dart';

import '../../features/authentication/views/login_view.dart';
import '../../features/authentication/views/otp_view.dart';
import '../../features/authentication/views/splash_view.dart';
import '../../features/consumer/views/addon_view.dart';
import '../../features/consumer/views/catalogue_view.dart';
import '../../features/consumer/views/consumer_shell.dart';
import '../../features/consumer/views/offers_view.dart';
import '../../features/consumer/views/profile_edit_view.dart';
import '../../features/consumer/views/recharge_view.dart';
import '../../features/consumer/views/subscribe_view.dart';
import '../../features/consumer/views/subscription_detail_view.dart';
import '../../features/consumer/views/transactions_view.dart';
import '../../features/rider/views/rider_route_view.dart';
import '../../features/rider/views/rider_stop_view.dart';
import '../../features/rider/views/rider_sync_view.dart';
import 'app_routes.dart';

abstract final class AppPages {
  static final pages = <GetPage<dynamic>>[
    GetPage(name: AppRoutes.splash, page: () => const SplashView()),
    GetPage(name: AppRoutes.login, page: () => const LoginView()),
    GetPage(name: AppRoutes.otp, page: () => const OtpView()),
    GetPage(name: AppRoutes.consumer, page: () => const ConsumerShell()),
    GetPage(name: AppRoutes.catalogue, page: () => const CatalogueView()),
    GetPage(name: AppRoutes.subscribe, page: () => const SubscribeView()),
    GetPage(name: AppRoutes.subscription, page: () => const SubscriptionDetailView()),
    GetPage(name: AppRoutes.addon, page: () => const AddonView()),
    GetPage(name: AppRoutes.recharge, page: () => const RechargeView()),
    GetPage(name: AppRoutes.transactions, page: () => const TransactionsView()),
    GetPage(name: AppRoutes.offers, page: () => const OffersView()),
    GetPage(name: AppRoutes.profileEdit, page: () => const ProfileEditView()),
    GetPage(name: AppRoutes.rider, page: () => const RiderRouteView()),
    GetPage(name: AppRoutes.riderStop, page: () => const RiderStopView()),
    GetPage(name: AppRoutes.riderSync, page: () => const RiderSyncView()),
  ];
}

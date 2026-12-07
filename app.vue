<template>
  <ApiErrorBanner />
  <NuxtLayout>
    <NuxtPage :key="$route.fullPath" />
  </NuxtLayout>
  <AppToast />
  <AppConfirm />
</template>

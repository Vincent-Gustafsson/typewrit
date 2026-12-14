<script lang="ts">
  import { goto } from '$app/navigation';
  import { me } from '../../lib/session';

  // Logged out, the layout shows the login page here; anyone already in goes home
  $effect(() => {
    if ($me?.signedUp) goto('/', { replace: true });
  });
</script>

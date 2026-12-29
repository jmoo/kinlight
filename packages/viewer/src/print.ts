import { mount } from 'svelte';
import Print from './ui/Print.svelte';
import './ui/print.css';

mount(Print, { target: document.getElementById('app')! });
